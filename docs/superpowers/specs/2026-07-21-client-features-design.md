# Client Feature Round — Design Spec (2026-07-21)

Six client-requested changes to the job application portal. Approved approach: targeted
design polish, store-only payouts, dual-mode referral linking, honest partner phrasing.

## 1. Design polish ("more professional")

Reference feel: Prometric / Pearson VUE / Korn Ferry — clean, corporate, whitespace-heavy.

- Keep current page structure and routes. No CSS framework added; refine `src/styles.css`.
- Palette: deep navy/slate primary, single accent color, neutral grays.
- Hero: tighter type scale, subtle gradient band, stronger primary CTA.
- Jobs list: card-style rows with hover states; department/employment-type badge chips.
- Consistent section rhythm: uniform vertical padding, eyebrow labels above headings.

## 2. Partners section

- New home-page section listing the organizations the client named (Prometric, NTS,
  Korn Ferry, CTSP, Pearson VUE, VIPKid, Cambly, Clickworker, TELUS International,
  MTurk, Concentrix, Appen, Foundever).
- Text-only name badges — **no logo images** (trademark risk).
- Hardcoded array in a new `PartnersSection` component (first pass; admin-editable later
  if requested).
- Wording: pending client confirmation of real agreements. Until confirmed, use honest
  phrasing ("Opportunities across leading assessment and outsourcing organizations"),
  not "we are partnered with".

## 3. Invigilator payment details

- Invigilator form gains: payment method (`bank | payoneer | wise | other`), account
  holder name, account number.
- `invigilators` table migration (via `recordMigration()`): `payment_method TEXT`,
  `account_holder TEXT`, `account_number_encrypted TEXT` — all nullable (legacy rows).
- Account number encrypted with existing `encryptSensitive` (AES-256-GCM), never
  returned to any public endpoint; admin sees masked tail (last 4) only.
- `invigilatorSchema` extended; new fields required for new registrations.
- No payout API. Admin sees amount owed; pays offline.

## 4. Referrals (invigilator recruits applicants, $1 per verified application)

Two linking modes, both active:

**Candidate side (auto-verified):** optional "Invigilator reference (INV-…)" field on
the application form. Server validates the reference exists; stores
`referred_by_invigilator_id` on `applications` (new nullable column, migration).

**Invigilator side (manual claims):** new panel on the invigilator page: enter own
INV- reference + email (both must match, defense against guessing) + one or more APP-
reference numbers. Each stored in new `referrals` table:

```sql
CREATE TABLE IF NOT EXISTS referrals (
  id TEXT PRIMARY KEY,
  invigilator_id TEXT NOT NULL REFERENCES invigilators(id),
  application_reference TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'claimed'
    CHECK(status IN ('claimed','verified','fake','duplicate')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (invigilator_id, application_reference)
);
```

- Reference formats validated with the existing regexes (`APP-\d{4}-[A-Z2-9]{10}`).
- Submission endpoint rate-limited via the existing rate-limit module.
- Unique constraint blocks one invigilator double-claiming the same application.

## 5. Admin fraud check (one click)

- New "Invigilators" tab in `AdminPage` (roles: `admin`, `reviewer`).
- List: name, reference, claimed count, verified count, amount owed (verified × $1.00,
  string money per repo convention).
- **Verify button** per invigilator (and a verify-all): recomputes every claim's status.
  Pure, idempotent — logic lives in `server/referrals.ts` (unit-tested):
  - APP reference does not exist → `fake`
  - Application's `referred_by_invigilator_id` set and ≠ claimant → `fake`
  - Same APP claimed by multiple invigilators → earliest claim wins (`created_at`),
    later claims → `duplicate`
  - APP exists and candidate entered this invigilator's code → `verified`
  - APP exists, no code entered → stays `claimed` (admin judgment call)
- Drill-down view lists each claim with its status.

## 6. WhatsApp help button

- Floating fixed bottom-right WhatsApp bubble on all pages.
- Links to `https://wa.me/<number>?text=<prefill>` using the number already served by
  `/api/support-contact` (from `messaging_config`).
- Hidden when no WhatsApp number is configured. Zero backend changes.

## Testing

- Unit (Vitest, colocated): referral status resolution in `server/referrals.ts`;
  schema validation additions.
- Route layer has no automated tests (repo convention) → manual checklist: candidate
  applies with INV code, invigilator submits claims, admin verifies, WhatsApp button
  opens chat, invigilator registration stores encrypted account number.

## Out of scope

- Automated payouts / payout provider integration.
- Admin-editable partner list.
- Invigilator login/accounts (claims are reference+email gated).
- Partner logo images.
