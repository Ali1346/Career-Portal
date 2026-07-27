# Job Application Portal — Master Architecture & Delivery Plan

Prepared for: Dubai-based client
Prepared as: Senior Full-Stack Developer + Security Architect deliverable
Date: 2026-07-14

> This document answers the Master Development Prompt in the exact order requested:
> Section 0 decision → Deliverable 1 (schema) → Deliverable 2 (architecture) → Deliverable 3 (API structure) → Deliverable 4 (security plan) → Deliverable 5 (sign-off gate).
> **No production code is generated until the client signs off on Section 0 and Section 8 (see the end).**

---

## Context: this is not a greenfield build

An MVP already exists in this repository. Any plan that ignores it wastes budget. The architecture below is written as **gap analysis against working code**, not generic boilerplate.

**Already built and verified in the current codebase:**

| Capability | Where | State |
|---|---|---|
| Unified candidate application form + single API | `server/index.ts` `/api/applications` | Working |
| Server-generated reference number `APP-YYYY-XXXXXXXX` | `server/index.ts` `publicReference()` | Working |
| International identity model (issuing country + type + number, CNIC gated to PK) | `server/schemas.ts` | Working |
| Field-level encryption of ID number (AES-256-GCM) | `server/crypto.ts` `encryptSensitive` | Working |
| Password hashing (scrypt, per-user salt, timing-safe compare) | `server/crypto.ts` | Working |
| File upload magic-byte validation + size limit + random rename + `0o600` | `server/uploads.ts` | Working |
| PayPal order create / capture / **signed webhook with idempotency** | `server/index.ts`, `server/paypal.ts` | Working |
| Per-IP + per-account auth rate limiting with exponential backoff | `server/rate-limit.ts` | Working |
| Audit log table + candidate/payment events | `server/db.ts`, `server/index.ts` | Working |
| Status lookup (reference + email, generic errors, rate-limited) | `server/index.ts` `/api/application-status` | Working |
| Strict schema validation, generic error responses, Helmet CSP, secrets in env | throughout | Working |

**Missing versus the Master Prompt (the actual work to quote):**

1. **Database engine** — currently SQLite (`node:sqlite`). Spec requires **PostgreSQL**. → migrate.
2. **Candidate accounts** — applications are currently anonymous. Spec requires email registration + session-bound verification link before applying.
3. **Admin dashboard** — no admin CRUD exists at all. Jobs are hardcoded seeds. This is the single largest missing module.
4. **Admin 2FA (TOTP), recovery email + recovery codes, new-device login alerts, force session revoke** — only basic password login exists.
5. **Site-wide announcement popup** — not present.
6. **DB-driven config** — payment accounts, fee-per-job, WhatsApp numbers, sender identities are currently in env/config. Spec requires admin-editable DB rows.
7. **WhatsApp Business Cloud API + transactional email** — not integrated.
8. **Object storage (S3-compatible)** — uploads are on local disk (`.data/uploads`). Spec forbids web-server filesystem storage.
9. **Stripe, Binance Pay, Payoneer** — only PayPal is wired; others are stubs.
10. **Position-retention rule** — not implemented.
11. **Additional form fields** — ID back image, profile picture, "other documents", two WhatsApp numbers, free-text skills, per-job custom fields.
12. **Frontend** — Vite SPA. Spec recommends **Next.js** for SEO on public job listings.

---

## Section 0 — WordPress vs Custom Stack (decision for client)

**Recommendation: build on the custom stack. Do not use WordPress. Requires written client sign-off before build.**

Every later requirement is hostile to stock WordPress:

- Automated, webhook-verified multi-provider payments with duplicate-transaction dedup and position-retention logic → requires custom server code and a relational schema WordPress does not model.
- DB-driven admin config for payment accounts and WhatsApp numbers, per-job custom fields, audit trail of every admin action → custom tables and access control.
- Session-bound email verification, admin TOTP + recovery codes + session revocation → outside WordPress's auth model without heavy plugins.
- Object storage, magic-byte upload validation, strict per-endpoint rate limiting.

Doing this on WordPress means writing all of the above as custom plugins, which **removes WordPress's only advantage (its ecosystem) while keeping its liabilities** (plugin attack surface, update fragility, PHP hosting). A custom Node/React stack is cheaper to secure and maintain for this feature set.

**Impact of the decision:** changes hosting model, cost, and timeline. Must be signed off before development, per the prompt.

---

## Deliverable 1 — Database Schema (PostgreSQL)

Target engine: **PostgreSQL 16**. The current SQLite schema in `server/db.ts` is the migration source; column names below preserve the existing ones where possible to keep the MVP data migratable.

```sql
-- ============ IDENTITY & ACCESS ============

CREATE TABLE admin_users (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email             CITEXT NOT NULL UNIQUE,
  password_hash     TEXT   NOT NULL,                      -- scrypt/argon2, never plaintext
  role              TEXT   NOT NULL CHECK (role IN ('admin','reviewer','payment_staff')),
  totp_secret_enc   TEXT,                                 -- AES-GCM encrypted TOTP seed (2FA)
  totp_enabled      BOOLEAN NOT NULL DEFAULT FALSE,
  recovery_email    CITEXT,                               -- backup recovery address
  active            BOOLEAN NOT NULL DEFAULT TRUE,
  password_changed_at TIMESTAMPTZ NOT NULL DEFAULT now(), -- sessions before this are invalid
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE admin_recovery_codes (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  code_hash     TEXT NOT NULL,                            -- hashed, single-use
  used_at       TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE admin_sessions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  token_hash    TEXT NOT NULL UNIQUE,                     -- sha256 of opaque cookie token
  ip            INET,
  user_agent    TEXT,
  issued_at     TIMESTAMPTZ NOT NULL DEFAULT now(),       -- compared to password_changed_at
  expires_at    TIMESTAMPTZ NOT NULL,
  revoked_at    TIMESTAMPTZ
);

CREATE TABLE admin_login_events (                          -- new-device / new-location alerting
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  email_tried   CITEXT,
  ip            INET,
  user_agent    TEXT,
  outcome       TEXT NOT NULL CHECK (outcome IN ('success','bad_password','bad_totp','locked')),
  is_new_device BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Candidate accounts (spec 2.1: register -> verify -> then apply)
CREATE TABLE candidates (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email             CITEXT NOT NULL UNIQUE,
  password_hash     TEXT   NOT NULL,
  email_verified_at TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE candidate_email_tokens (                      -- session-bound verification link
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_id   UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
  token_hash     TEXT NOT NULL UNIQUE,
  session_binding TEXT NOT NULL,                           -- ties link to originating browser session
  expires_at     TIMESTAMPTZ NOT NULL,
  consumed_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ JOBS ============

CREATE TABLE jobs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title            TEXT NOT NULL,
  department       TEXT NOT NULL,
  project_code     TEXT,
  location         TEXT NOT NULL,
  employment_type  TEXT NOT NULL,
  description      TEXT NOT NULL,
  required_documents JSONB NOT NULL DEFAULT '[]',          -- admin-defined per job
  fee_amount       NUMERIC(10,2) NOT NULL DEFAULT 0,       -- per-job fee, DB-driven not hardcoded
  fee_currency     TEXT NOT NULL DEFAULT 'USD',
  last_date_to_apply DATE,
  status           TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_by       UUID REFERENCES admin_users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE job_questions (                                -- per-job custom fields on the unified form
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id       UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  label        TEXT NOT NULL,
  field_type   TEXT NOT NULL CHECK (field_type IN ('text','number','select','checkbox')),
  options      JSONB,
  required     BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order   INTEGER NOT NULL DEFAULT 0
);

-- ============ APPLICATIONS ============

CREATE TABLE applications (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference         TEXT NOT NULL UNIQUE,                  -- APP-YYYY-XXXXXXXX (public tracking id)
  job_id            UUID NOT NULL REFERENCES jobs(id),
  candidate_id      UUID REFERENCES candidates(id),
  slot_number       INTEGER NOT NULL,                      -- position-retention (see rule below)
  full_name         TEXT NOT NULL,
  email             CITEXT NOT NULL,
  whatsapp_primary  TEXT NOT NULL,                         -- two WhatsApp numbers per spec 3
  whatsapp_secondary TEXT,
  nationality       TEXT NOT NULL,
  country           TEXT NOT NULL,
  city              TEXT NOT NULL,
  identity_issuing_country      TEXT NOT NULL,
  identity_document_type        TEXT NOT NULL,
  identity_document_number_enc  TEXT NOT NULL,             -- AES-GCM at rest
  skills            TEXT,                                  -- free-text skills field
  custom_answers    JSONB NOT NULL DEFAULT '{}',           -- answers to job_questions
  status            TEXT NOT NULL DEFAULT 'payment_pending'
                    CHECK (status IN ('payment_pending','submitted','under_review','accepted','rejected')),
  rejection_reason  TEXT,                                  -- mandatory when status=rejected
  payment_status    TEXT NOT NULL DEFAULT 'pending'
                    CHECK (payment_status IN ('pending','processing','paid','failed','refunded')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (job_id, slot_number)                             -- one stable slot per position per job
);
CREATE INDEX idx_applications_job_created ON applications (job_id, created_at);
CREATE INDEX idx_applications_email ON applications (email);

-- Position-retention support: stable slot per (job, candidate identity).
-- On first apply -> assign next slot_number for that job.
-- On reject + reapply -> look up the existing slot for (job_id, candidate identity) and REUSE it,
-- so the row keeps its original ordering index instead of appending to the end.
CREATE TABLE application_slots (
  job_id         UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  candidate_key  TEXT NOT NULL,                            -- stable hash of candidate identity for that job
  slot_number    INTEGER NOT NULL,
  PRIMARY KEY (job_id, candidate_key),
  UNIQUE (job_id, slot_number)
);

-- ============ DOCUMENTS (object storage, not DB blobs) ============

CREATE TABLE documents (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID REFERENCES applications(id) ON DELETE CASCADE,
  invigilator_id UUID,                                     -- FK added after invigilators table
  doc_type       TEXT NOT NULL CHECK (doc_type IN
                   ('id_front','id_back','resume','profile_picture','other')),
  storage_key    TEXT NOT NULL,                            -- S3 object key; file never in web root
  mime_type      TEXT NOT NULL,                            -- validated by magic bytes
  size_bytes     INTEGER NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ PAYMENTS ============

CREATE TABLE payments (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id          UUID NOT NULL REFERENCES applications(id),
  provider                TEXT NOT NULL CHECK (provider IN ('stripe','paypal','binance_pay','payoneer')),
  provider_order_id       TEXT,
  provider_transaction_id TEXT,
  amount                  NUMERIC(10,2) NOT NULL,
  currency                TEXT NOT NULL,
  status                  TEXT NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending','processing','paid','failed','refunded')),
  verified_at             TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Duplicate-payment prevention (spec 4): dedupe on transaction + application PAIR,
  -- so one candidate paying two different fees for two different jobs is allowed,
  -- but the same transaction cannot be reused across applications.
  UNIQUE (provider, provider_transaction_id, application_id)
);

CREATE TABLE webhook_events (                               -- idempotency ledger for provider callbacks
  provider     TEXT NOT NULL,
  event_id     TEXT NOT NULL,
  event_type   TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)
);

-- ============ INVIGILATORS ============

CREATE TABLE invigilators (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference      TEXT NOT NULL UNIQUE,                     -- INV-YYYY-XXXXXXXX
  full_name      TEXT NOT NULL,
  email          CITEXT NOT NULL,
  phone          TEXT NOT NULL,
  whatsapp       TEXT NOT NULL,
  country        TEXT NOT NULL,
  city           TEXT NOT NULL,
  identity_document_number_enc TEXT NOT NULL,
  qualification  TEXT NOT NULL,
  experience     TEXT NOT NULL,
  availability   TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'submitted'
                 CHECK (status IN ('submitted','under_review','approved','rejected','suspended')),
  reviewed_by    UUID REFERENCES admin_users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE documents ADD CONSTRAINT fk_doc_invigilator
  FOREIGN KEY (invigilator_id) REFERENCES invigilators(id) ON DELETE CASCADE;

-- ============ ANNOUNCEMENTS / POPUP ============

CREATE TABLE announcements (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,                               -- admin-editable, not hardcoded
  link_url    TEXT,
  enabled     BOOLEAN NOT NULL DEFAULT FALSE,
  starts_at   TIMESTAMPTZ,                                 -- schedule active window
  ends_at     TIMESTAMPTZ,
  updated_by  UUID REFERENCES admin_users(id),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ DB-DRIVEN CONFIG (payment accounts, WhatsApp) ============

CREATE TABLE payment_config (                              -- editable in admin UI, NEVER shown on public pages
  provider        TEXT PRIMARY KEY CHECK (provider IN ('stripe','paypal','binance_pay','payoneer')),
  enabled         BOOLEAN NOT NULL DEFAULT FALSE,
  account_ref_enc TEXT,                                    -- merchant/account identifiers, encrypted
  mode            TEXT NOT NULL DEFAULT 'sandbox' CHECK (mode IN ('sandbox','live')),
  updated_by      UUID REFERENCES admin_users(id),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- NOTE: provider API secrets/webhook secrets stay in the secrets manager / env,
-- NOT in this table. This table holds admin-editable, non-secret operational config only.

CREATE TABLE messaging_config (                            -- WhatsApp numbers + email sender, DB-driven
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel      TEXT NOT NULL CHECK (channel IN ('whatsapp','email')),
  purpose      TEXT NOT NULL,                              -- 'support','notifications', etc.
  value        TEXT NOT NULL,                              -- phone number or sender identity
  active       BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by   UUID REFERENCES admin_users(id),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ AUDIT LOG ============

CREATE TABLE admin_audit_log (
  id           BIGSERIAL PRIMARY KEY,
  actor_type   TEXT NOT NULL,                              -- 'admin','candidate','payment_provider','system'
  actor_id     UUID,
  action       TEXT NOT NULL,                              -- 'job.updated','payment_config.changed', etc.
  entity_type  TEXT NOT NULL,
  entity_id    TEXT NOT NULL,
  metadata     JSONB,
  ip           INET,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_created ON admin_audit_log (created_at);
```

**Position-retention rule (spec 4), precisely:** ordering uses `applications.slot_number`, never array position or `created_at` alone. First application for a `(job, candidate)` reserves a slot via `application_slots`. On rejection the row and its slot are retained. On reapplication, the backend finds the existing `(job_id, candidate_key)` slot and writes the new application with that same `slot_number` (inside a `SERIALIZABLE`/`BEGIN IMMEDIATE` transaction to avoid slot races). Result: index #11 stays #11 across reject→reapply and any DB reordering.

---

## Deliverable 2 — High-Level System Architecture

```
                         ┌───────────────────────────────────────────────┐
                         │                  CLIENTS                        │
                         │   Public web (Next.js SSR/SSG)   Admin SPA      │
                         └───────────────┬───────────────────────┬────────┘
                                         │ HTTPS                  │ HTTPS + cookie session + 2FA
                                         ▼                        ▼
        ┌────────────────────────────────────────────────────────────────────┐
        │                         API GATEWAY / EDGE                            │
        │  TLS · HSTS · Helmet CSP · CORS(allowlist) · per-endpoint rate limit  │
        └───────────────┬───────────────────────────────────┬──────────────────┘
                        │                                     │
          ┌─────────────▼─────────────┐          ┌────────────▼─────────────┐
          │   PUBLIC / CANDIDATE API   │          │        ADMIN API          │
          │  auth(register/verify)     │          │  RBAC: admin/reviewer/    │
          │  jobs(read) · applications │          │        payment_staff      │
          │  status lookup · payments  │          │  jobs CRUD · applications │
          │  invigilator register      │          │  accept/reject · config   │
          │  announcements(read)       │          │  announcements · audit    │
          └───────┬─────────────┬──────┘          └────────────┬─────────────┘
                  │             │                               │
                  │             │                               │
     ┌────────────▼───┐  ┌──────▼────────────┐      ┌───────────▼───────────┐
     │  PostgreSQL     │  │  Object Storage   │      │   Async Notifications  │
     │  (all tables)   │  │  (S3-compatible,  │      │   queue → workers      │
     │  audit + config │  │  outside web root)│      │                        │
     └─────────────────┘  └───────────────────┘      └───────┬───────────────┘
                                                              │
                            ┌─────────────────────────────────┼──────────────────┐
                            ▼                                  ▼                  ▼
                   ┌─────────────────┐            ┌────────────────────┐  ┌──────────────┐
                   │ Payment providers│───webhook─▶│  Webhook receiver  │  │ WhatsApp Cloud│
                   │ Stripe/PayPal/   │  (signed,  │  verify sig+amount │  │ API + Email   │
                   │ Binance/Payoneer │  idempotent)│  → mark paid       │  │ (SendGrid/SES)│
                   └─────────────────┘            └────────────────────┘  └──────────────┘
```

**Five flows:**

1. **Candidate flow:** register → session-bound email verify → log in → pick job → fill unified form (+ per-job custom fields) → upload docs to object storage → server creates application (`payment_pending`) + reserves slot → proceed to payment step.
2. **Payment flow:** server creates provider order (pending `payments` row) → candidate pays on provider → provider sends **signed webhook** → receiver verifies signature + amount + currency + reference + dedupes on `(provider, txn, application)` and `webhook_events` → marks `paid`, advances application to `submitted`, fires notification. Frontend redirect is never trusted alone.
3. **Admin flow:** email + password + **TOTP 2FA** → cookie session (hashed token) checked against `password_changed_at` → RBAC per route → all mutations write `admin_audit_log`.
4. **Notification flow:** backend events (`payment.verified`, `application.accepted`, `application.rejected`) enqueue messages → workers send via WhatsApp Cloud API + email, using **DB-driven** numbers/senders from `messaging_config`.
5. **Announcement flow:** admin edits `announcements` row (text/link/schedule/enable) → public site reads active announcement → popup renders on each page load.

---

## Deliverable 3 — API Route / Module Structure

```
server/
  config.ts              # env parse + validation (exists; extend for Postgres, Stripe, WhatsApp, S3)
  db/
    pool.ts              # pg pool (replaces node:sqlite)
    migrations/          # versioned SQL migrations (schema above)
  crypto.ts              # scrypt/argon2 + AES-GCM (exists)
  rate-limit.ts          # per-endpoint limiters (exists; back account store with Redis in prod)
  storage.ts             # S3-compatible put/get with signed URLs (new)
  uploads.ts             # magic-byte validation (exists; retarget to storage.ts)
  notifications/
    whatsapp.ts          # WhatsApp Cloud API client (new)
    email.ts             # transactional email client (new)
    worker.ts            # queue consumer (new)
  payments/
    index.ts             # provider registry / pluggable interface
    paypal.ts            # exists
    stripe.ts            # new
    binance.ts           # new
    payoneer.ts          # new (may be manual/semi-auto — see spec note)
  auth/
    admin.ts             # login, TOTP verify, recovery codes, session revoke
    candidate.ts         # register, session-bound email verify, login
    middleware.ts        # requireAdmin(role), requireCandidate, CSRF
  routes/
    public.ts            # GET /api/jobs, /api/announcements/active, /api/payment-providers
    applications.ts      # POST /api/applications, POST /api/application-status
    payments.ts          # POST /api/payments/create, /capture; POST /api/webhooks/:provider
    invigilators.ts      # POST /api/invigilators
    admin/
      jobs.ts            # CRUD /api/admin/jobs
      applications.ts    # list/filter, accept, reject(reason)
      config.ts          # payment_config, messaging_config
      announcements.ts   # CRUD
      invigilators.ts    # review/approve
      audit.ts           # read audit log
  index.ts               # app assembly, error handler (exists)
```

**Public / candidate endpoints:** `POST /api/auth/candidate/register`, `POST /api/auth/candidate/verify`, `POST /api/auth/candidate/login`, `GET /api/jobs`, `GET /api/jobs/:id`, `GET /api/announcements/active`, `GET /api/payment-providers`, `POST /api/applications`, `POST /api/application-status`, `POST /api/payments/create`, `POST /api/payments/:provider/capture`, `POST /api/webhooks/:provider`, `POST /api/invigilators`.

**Admin endpoints (all `requireAdmin`, all audited):** `POST /api/auth/admin/login`, `POST /api/auth/admin/totp`, `POST /api/auth/admin/sessions/revoke-all`, `CRUD /api/admin/jobs`, `GET /api/admin/applications`, `POST /api/admin/applications/:id/accept`, `POST /api/admin/applications/:id/reject`, `CRUD /api/admin/announcements`, `PUT /api/admin/config/payments`, `PUT /api/admin/config/messaging`, `GET/POST /api/admin/invigilators`, `GET /api/admin/audit`.

---

## Deliverable 4 — Security Implementation Plan (mapped to Section 7)

| # | Requirement | Plan | Current state |
|---|---|---|---|
| 1 | **Secrets management** | All secrets in env / secrets manager; nothing in frontend bundle or git. Add **gitleaks** pre-commit hook + CI job. | Env-based already; gitleaks **to add** |
| 2 | **Rate limiting** | Per-endpoint tiers, all thresholds env-configurable: strict auth (per-IP + per-account exponential backoff, no permanent lockout), moderate public, loose authenticated. Move account store to **Redis** for multi-instance. | Built (`rate-limit.ts`); Redis backing **to add** |
| 3 | **Input validation** | Zod strict schemas on every endpoint; reject non-conforming outright (not sanitize). Extend to new admin routes. | Built for existing routes; extend to new |
| 4 | **Error handling** | Generic client messages; full detail logged server-side (pino, with redaction). | Built (`index.ts` error handler + pino redact) |
| 5 | **Dependency audit** | `npm audit --omit=dev` in CI + Snyk; fail build on high/critical; list by severity, patch/replace. | `audit` script exists; CI gate **to add** |
| 6 | **File upload safety** | Magic-byte validation, size limit, random rename, store in **object storage outside web root**, serve via authenticated permission-checked route, never executable. | Magic-byte + rename + size built; **move to S3** |
| 7 | **Credential storage** | scrypt (current) or argon2id, per-user salt, timing-safe compare. | Built (`crypto.ts`) |
| 8 | **Admin compromise protection** | Mandatory TOTP 2FA, recovery email + single-use recovery codes, new-device/location login alerts, force-revoke-all-sessions, full admin audit log, session invalidation on password change. | Password + sessions + audit built; **2FA, recovery, alerts, revoke to add** |

**Additional controls (from review doc §12, retained):** CSRF tokens for cookie-authed admin actions + SameSite=strict; RBAC server-side on every admin route; no admin data in public bundle; IDOR prevention (public reference ≠ DB id, ownership checks); signed idempotent payment webhooks with amount/currency/reference verification; sensitive fields encrypted at rest (AES-GCM); HTTPS/HSTS; security headers via Helmet CSP; CAPTCHA on public forms if abuse appears; data-retention policy for identity documents.

---

## Deliverable 5 — Sign-off Gate (Sections 0 and 8)

**Two decisions block code generation. Both need written client sign-off first.**

**A. Section 0 — Stack decision.** Confirm **custom Node/React (Next.js) + PostgreSQL**, not WordPress. This sets hosting, cost, and timeline. → *Awaiting client sign-off.*

**B. Section 8 — Credential sequencing.** Recommended: create the real production admin + 2FA **only after** production deploy, via a **one-time admin-invite/setup link** generated by the deploy script. No default/shared password in code. Dev/staging use throwaway admin credentials destroyed before go-live. So no real production credential ever exists in code, logs, or a developer `.env`. → *Awaiting client sign-off.*

**Scope changes to flag explicitly to the client (per prompt):**

1. **Payment = automated gateway confirmation**, replacing the earlier "upload payment screenshot" concept. Confirmation comes from the provider's webhook/API, not a manual upload. (Prompt Section 3.)
2. **Payoneer may not support checkout-style auto-confirmation** for the client's account. If not, it becomes a manual/semi-automatic method with admin verification, not a fully automated one. (Review doc §8.)
3. **Frontend migration Vite → Next.js** for public-listing SEO, if the client wants search visibility on job posts. The current SPA works but is not SEO-optimal.

---

## Suggested build order (once signed off)

1. Migrate SQLite → PostgreSQL; wire pg pool + migrations (keep existing MVP data).
2. Object storage for uploads; retarget `uploads.ts`.
3. Candidate accounts + session-bound email verification.
4. Admin dashboard: jobs CRUD, applications list/accept/reject, audit views.
5. Admin 2FA (TOTP) + recovery codes + login alerts + session revoke.
6. DB-driven `payment_config` + `messaging_config`; announcement popup.
7. Position-retention slots; extra form fields (ID back, profile pic, other docs, 2 WhatsApp, skills, per-job questions).
8. Payments: Stripe + Binance; Payoneer (auto or manual per provider capability).
9. WhatsApp Cloud API + transactional email notification workers.
10. Security hardening: gitleaks CI, Snyk gate, Redis-backed limits, CSRF, CAPTCHA; full pen-test pass.
11. Next.js migration for public SEO (if approved).
```
```
