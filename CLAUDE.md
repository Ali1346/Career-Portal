# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

An international job-application portal: one candidate application form for every role, a separate invigilator form, private application references, status lookup, safe document intake, admin dashboard, and server-verified provider payments. Single npm package holding both the React frontend (`src/`) and the Express backend (`server/`), both TypeScript, both run through `tsx` (there is no separate compiled server build — `npm start` runs `tsx server/index.ts` directly).

## Commands

```bash
npm run dev        # dev:check (validates DB/env) then API (tsx watch :4000) + Vite (:5173) via concurrently
npm run dev:api    # backend only — use when concurrently's -k kills Vite because the API failed to boot
npm run dev:web    # frontend only (Vite) — renders pages without a working backend
npm run build      # tsc -b (typecheck) then vite build → dist/
npm run lint       # eslint . --max-warnings=0  (CI gate)
npm test           # vitest run
npm run audit      # npm audit --omit=dev
npm run admin:create -- <email> <password> [admin|reviewer|payment_staff]   # bootstrap/reset a staff account

# single test file / single test:
npx vitest run server/stripe.test.ts
npx vitest run -t "verifyStripeSignature"

# local infra (Postgres + MinIO) for a real end-to-end run:
docker compose up -d
```

Local dev needs PostgreSQL reachable at `DATABASE_URL` (default `postgres://portal:portal@localhost:5432/portal`, matches `docker-compose.yml`). `dev:check` fails fast if it is unreachable. SendGrid/S3/Stripe/PayPal are optional in dev — when absent, emails and verification links are logged to the API console, uploads fall back to the local `.data/` folder, and those payment buttons show as unavailable.

## Configuration is validated and fail-fast

`server/config.ts` parses **all** env vars through a Zod schema at import time and throws (process won't start) on anything invalid. Two consequences worth knowing before editing `.env`:

- **Empty strings are not "absent".** Optional vars like `S3_BUCKET` use `.min(1).optional()`, so `S3_BUCKET=` (empty) fails validation — leave the line out entirely to disable a feature, don't blank it.
- **Production hard-requires** `FIELD_ENCRYPTION_KEY`, S3 (`S3_BUCKET`/`S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY`), and `SENDGRID_API_KEY`; live payment keys are refused unless `NODE_ENV=production`. `paypalConfigured` / `stripeConfigured` / `s3Configured` / `emailConfigured` booleans gate feature availability throughout the code.

## Database & schema

`server/db.ts` owns the pool and the schema. There is no external migration tool: `initDb()` (called at server start) runs the `CREATE TABLE IF NOT EXISTS` block in `export const schema`, then applies incremental changes recorded in a `schema_migrations` table via `recordMigration()`. The app creates and seeds its own tables on first boot — never write manual DDL for deployment. `NUMERIC` is parsed as a JS string (see `pg.types.setTypeParser(1700, …)`) so money keeps exact decimal form; fee amounts are strings matching `\d+\.\d{2}`.

## Auth model (both candidate and admin)

Cookie-based sessions where the DB stores **only the SHA-256 hash** of a random token, never the token itself. Middleware lives at the top of `server/index.ts`:

- `requireCandidate` — candidate cookie `portal_candidate`.
- `requireAdminAuthed(...roles)` — admin is signed in but 2FA enrolment is NOT required (used for `/me` and the 2FA-setup routes).
- `requireAdmin(...roles)` — full access: signed in **and** TOTP-enrolled. Admin 2FA is mandatory and enforced here, not optional. Roles are `admin` / `reviewer` / `payment_staff`.

Identity-document numbers are AES-256-GCM encrypted (`server/crypto.ts`, `encryptSensitive`/`decryptSensitive`); passwords use scrypt. Public references (`APP-YYYY-…`, `INV-YYYY-…`) are random — never expose DB ids or identity numbers.

## Payments — server-verified, provider-agnostic

The `payments`, `payment_config`, and `webhook_events` tables are provider-agnostic by design. `applyCompletedPayment(provider, orderId, …)` in `server/index.ts` is the **single** path that marks a payment paid and advances the application to `submitted` — it re-checks amount and currency against the stored record and is idempotent (early-returns if already paid). Browser redirects never advance anything; only a server-side capture/confirm (`/api/payments/{paypal/capture,stripe/confirm}`) or a signature-verified webhook (`/api/webhooks/{paypal,stripe}`) does. Webhook replay-safety comes from the `webhook_events` (provider, event_id) primary key. Stripe signature verification needs the raw request bytes — `express.json`'s `verify` hook stashes them on `req.rawBody`. When adding a provider, follow `server/stripe.ts` / `server/paypal.ts`: build create + verify functions, branch in `/api/payments/create`, and route its webhook through `applyCompletedPayment`.

## Uploads

`server/uploads.ts` + `server/storage.ts`: files are held in memory, validated by magic-bytes (`file-type`) that must match both a per-field allowlist **and** the declared MIME, then stored under a random UUID key either in S3 (`s3Driver`) or the local `.data/` fallback (`localDriver`, dev only — production refuses to start without S3). Downloads are always served `Content-Disposition: attachment` with `nosniff`.

## Frontend

No router library — `src/lib/navigation.ts` maps `location.pathname` to a route string and `App.tsx` switches on it (`navigate()` uses `history.pushState` + a `popstate` event). `AdminPage` is `React.lazy`-loaded so the admin bundle stays out of the applicant's download. All API calls go through the `api()` helper in `src/lib/api.ts`; Vite proxies `/api` → `:4000` in dev, and in production the backend serves the built `dist/` itself.

## Tests

Vitest, `*.test.ts` colocated next to sources in `server/` and `src/lib/`. Coverage is unit-level (crypto, totp, storage, stripe signature, notifications, navigation). **The route layer in `server/index.ts` has no automated tests** — payment and auth flows are only exercised by running the app, so verify those paths manually (or with a live/sandbox run) after changing them.

## Deployment

Production runs as a persistent Node process behind Nginx — it is **not** serverless-compatible (uses `app.listen`, background `setInterval` cleanup, in-memory rate-limit/backoff state, a pg pool). `docker-compose.prod.yml` is the confirmed single-server ("Option 1") stack: app + PostgreSQL + MinIO, app bound to `127.0.0.1:4000`. `scripts/deploy-option1.sh` runs the whole fresh-VPS deployment. `docs/user-guide/` holds a step-by-step manual generated from `docs/user-guide/assets/build-scripts/build-docx.js`; that folder is CommonJS Node tooling and is intentionally excluded from ESLint (`docs/**` in the ignore list), so don't "fix" it to ESM.

## Project status & cross-account handoff (transient — July 2026)

This section lets a fresh Claude Code instance (possibly on another account/machine) pick up mid-deployment. Update or delete it once the site is in real production.

**Where the project is:** a **temporary preview** is LIVE for client approval — NOT production. The client (Alzahid Jobs) approved the **budget plan (Option 1)**: everything on one small server, ~US$85–96/yr running cost.

**The live preview:**
- URL: `http://46.224.200.204` (HTTP only, no domain/cert yet — browser shows "Not secure", which is expected for the preview).
- Host: a Hetzner CPX12 VPS (2 GB RAM), Ubuntu 26.04.
- Running in **dev mode** (`NODE_ENV=development`) via two systemd units on the server: `portal-api` (`tsx server/index.ts` on :4000) and `portal-web` (`vite` on :80, config edited on the server to `host:0.0.0.0, port:80, allowedHosts:true`). PostgreSQL + MinIO run via `docker compose up -d` (the dev `docker-compose.yml`). App code lives at `/root/app`, transferred by `scp` (a tarball) rather than `git clone`, because the GitHub repo is private and the server has no GitHub auth.
- Because it's dev mode with no SendGrid/S3, uploads use local disk and email **verification links are logged to the journal, not emailed** (`journalctl -u portal-api`). This is why "signup emails don't arrive" — not a bug.

**Immediate next step (was in progress):** wire up **SendGrid free tier** so the preview sends real verification emails — the operator was signing up and will supply `SENDGRID_API_KEY` + a verified sender address to drop into the server `.env` (then `systemctl restart portal-api`). Setting `SENDGRID_API_KEY` flips `emailConfigured` true and real sends begin even in dev mode.

**Full launch (after client pays):** fresh **production** deploy via `docker-compose.prod.yml` on a cheaper right-sized server (target ~$5–7/mo: Hetzner CAX11 Arm/4 GB if in stock, else CX22 x86) with a real domain, Let's Encrypt HTTPS, SendGrid, and live Stripe/PayPal keys + webhooks. Take ≥50% payment up front; don't hand over admin access until paid.

**Access a new instance will need from the operator (NOT in this repo):** the SSH private key to reach the server (`~/.ssh/id_ed25519` on the operator's machine), the demo admin password + TOTP secret (a throwaway `admin@careerportal.demo` account, 2FA enabled), and any service keys. The repo itself is private at `github.com/Ali1346/Career-Portal`; all secrets live only in the server `.env` and the operator's password manager.

**Server-side quirk of the preview only:** `vite.config.ts` on the server was modified for public binding; the repo's committed `vite.config.ts` is the normal dev-proxy version — don't confuse the two.
