# Client Feature Round Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add invigilator referrals ($1/verified application) with one-click fraud verification, invigilator payment details, a partners section, a floating WhatsApp help button, and a professional design polish.

**Architecture:** Referral claims live in a new `referrals` table; verification is a pure function in `server/referrals.ts` (unit-tested) invoked by an idempotent admin endpoint. Candidate-entered INV codes stored on `applications.referred_by_invigilator_id` are the trust anchor. Account numbers reuse the existing AES-256-GCM `encryptSensitive`. Frontend follows existing no-router page/component patterns.

**Tech Stack:** Express + pg (no migration tool — `initDb()` pattern), Zod, React 18, Vitest, plain CSS (`src/styles.css`).

**Spec:** `docs/superpowers/specs/2026-07-21-client-features-design.md`

**Repo conventions that bind this plan:**
- Route layer (`server/index.ts`) has NO automated tests — verify by typecheck + manual checklist (Task 12).
- Money is a string `\d+\.\d{2}`.
- Public references: `APP-\d{4}-[A-Z2-9]{10}` / `INV-\d{4}-[A-Z2-9]{10}`. Never expose DB ids publicly (admin endpoints may use ids).
- Schema changes: edit `export const schema` in `server/db.ts` AND add `ALTER TABLE ... IF NOT EXISTS` backfills in `initDb()`, then `recordMigration()`.

---

### Task 1: Database — referrals table, application referral column, invigilator payment columns

**Files:**
- Modify: `server/db.ts` (schema block ~line 141-155 and `initDb()` ~line 278)

- [ ] **Step 1: Add columns to `invigilators` CREATE TABLE and a new `referrals` CREATE TABLE in `schema`**

In the `schema` template string, replace the `invigilators` block with:

```sql
  CREATE TABLE IF NOT EXISTS invigilators (
    id TEXT PRIMARY KEY,
    reference TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    country TEXT NOT NULL,
    city TEXT NOT NULL,
    qualification TEXT NOT NULL,
    experience TEXT NOT NULL,
    availability TEXT NOT NULL,
    payment_method TEXT,
    account_holder TEXT,
    account_number_encrypted TEXT,
    status TEXT NOT NULL DEFAULT 'submitted',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS referrals (
    id TEXT PRIMARY KEY,
    invigilator_id TEXT NOT NULL REFERENCES invigilators(id) ON DELETE CASCADE,
    application_reference TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'claimed' CHECK(status IN ('claimed','verified','fake','duplicate')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (invigilator_id, application_reference)
  );
  CREATE INDEX IF NOT EXISTS idx_referrals_application ON referrals(application_reference);
```

Note: `applications.referred_by_invigilator_id` is a **soft reference (no FK)** because `applications` is created before `invigilators` in the schema string. Add to the `applications` CREATE TABLE (after `whatsapp_secondary TEXT,`):

```sql
    referred_by_invigilator_id TEXT,
```

- [ ] **Step 2: Add backfills + migration record in `initDb()`**

After the existing step-7 backfill loop (~line 306), add:

```ts
  // Backfill for referrals + invigilator payment details.
  await pool.query('ALTER TABLE applications ADD COLUMN IF NOT EXISTS referred_by_invigilator_id TEXT')
  for (const alter of [
    'ADD COLUMN IF NOT EXISTS payment_method TEXT',
    'ADD COLUMN IF NOT EXISTS account_holder TEXT',
    'ADD COLUMN IF NOT EXISTS account_number_encrypted TEXT',
  ]) await pool.query(`ALTER TABLE invigilators ${alter}`)
  await recordMigration('0002_referrals_and_invigilator_payment', 'Referral claims, application referral link, invigilator payout details')
```

- [ ] **Step 3: Verify boot against local Postgres**

Run: `docker compose up -d` (if not running) then `npm run dev:api` — wait for listen log, Ctrl+C.
Expected: no schema errors on startup.

- [ ] **Step 4: Commit**

```bash
git add server/db.ts
git commit -m "feat: add referrals table and invigilator payment columns"
```

---

### Task 2: Pure referral verification logic (TDD)

**Files:**
- Create: `server/referrals.ts`
- Create: `server/referrals.test.ts`

Rules (from spec):
1. Application reference not found → `fake`
2. Application has `referred_by_invigilator_id` set: matching claimant → `verified`, any other claimant → `fake`
3. Application has no referral code: earliest claim (by `created_at`, tiebreak `id`) → `claimed`, later claims on the same reference → `duplicate`

- [ ] **Step 1: Write the failing tests**

`server/referrals.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { resolveClaimStatuses, type ClaimInput } from './referrals.ts'

const claim = (overrides: Partial<ClaimInput>): ClaimInput => ({
  id: 'c1', invigilatorId: 'inv-a', applicationReference: 'APP-2026-ABCDEFGHJK',
  createdAt: new Date('2026-07-01T00:00:00Z'), ...overrides,
})

describe('resolveClaimStatuses', () => {
  it('marks claims for unknown applications as fake', () => {
    const result = resolveClaimStatuses([claim({})], new Map())
    expect(result.get('c1')).toBe('fake')
  })

  it('verifies the claimant matching the candidate-entered code', () => {
    const apps = new Map([['APP-2026-ABCDEFGHJK', { referredById: 'inv-a' }]])
    expect(resolveClaimStatuses([claim({})], apps).get('c1')).toBe('verified')
  })

  it('marks a non-matching claimant as fake when the application names another invigilator', () => {
    const apps = new Map([['APP-2026-ABCDEFGHJK', { referredById: 'inv-b' }]])
    expect(resolveClaimStatuses([claim({})], apps).get('c1')).toBe('fake')
  })

  it('keeps the earliest claim as claimed and marks later ones duplicate when no code exists', () => {
    const apps = new Map([['APP-2026-ABCDEFGHJK', { referredById: null }]])
    const claims = [
      claim({ id: 'late', invigilatorId: 'inv-b', createdAt: new Date('2026-07-02T00:00:00Z') }),
      claim({ id: 'early', invigilatorId: 'inv-a', createdAt: new Date('2026-07-01T00:00:00Z') }),
    ]
    const result = resolveClaimStatuses(claims, apps)
    expect(result.get('early')).toBe('claimed')
    expect(result.get('late')).toBe('duplicate')
  })

  it('breaks created_at ties by id for determinism', () => {
    const apps = new Map([['APP-2026-ABCDEFGHJK', { referredById: null }]])
    const t = new Date('2026-07-01T00:00:00Z')
    const claims = [
      claim({ id: 'b', invigilatorId: 'inv-b', createdAt: t }),
      claim({ id: 'a', invigilatorId: 'inv-a', createdAt: t }),
    ]
    const result = resolveClaimStatuses(claims, apps)
    expect(result.get('a')).toBe('claimed')
    expect(result.get('b')).toBe('duplicate')
  })

  it('verifies the matching claimant even when another invigilator claimed first', () => {
    const apps = new Map([['APP-2026-ABCDEFGHJK', { referredById: 'inv-b' }]])
    const claims = [
      claim({ id: 'first', invigilatorId: 'inv-a', createdAt: new Date('2026-07-01T00:00:00Z') }),
      claim({ id: 'second', invigilatorId: 'inv-b', createdAt: new Date('2026-07-02T00:00:00Z') }),
    ]
    const result = resolveClaimStatuses(claims, apps)
    expect(result.get('first')).toBe('fake')
    expect(result.get('second')).toBe('verified')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run server/referrals.test.ts`
Expected: FAIL — cannot resolve `./referrals.ts`.

- [ ] **Step 3: Implement `server/referrals.ts`**

```ts
export type ReferralStatus = 'claimed' | 'verified' | 'fake' | 'duplicate'

export type ClaimInput = {
  id: string
  invigilatorId: string
  applicationReference: string
  createdAt: Date
}

export type ReferralApplication = { referredById: string | null }

// Pure, idempotent resolution of every claim's status. Safe to re-run at any time.
export function resolveClaimStatuses(
  claims: ClaimInput[],
  applications: Map<string, ReferralApplication>,
): Map<string, ReferralStatus> {
  const result = new Map<string, ReferralStatus>()
  const byReference = new Map<string, ClaimInput[]>()
  for (const item of claims) {
    const group = byReference.get(item.applicationReference) ?? []
    group.push(item)
    byReference.set(item.applicationReference, group)
  }
  for (const [reference, group] of byReference) {
    const application = applications.get(reference)
    if (!application) {
      for (const item of group) result.set(item.id, 'fake')
      continue
    }
    if (application.referredById) {
      for (const item of group) result.set(item.id, item.invigilatorId === application.referredById ? 'verified' : 'fake')
      continue
    }
    const ordered = [...group].sort((a, b) =>
      a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
    ordered.forEach((item, index) => result.set(item.id, index === 0 ? 'claimed' : 'duplicate'))
  }
  return result
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run server/referrals.test.ts`
Expected: 6 passed.

- [ ] **Step 5: Commit**

```bash
git add server/referrals.ts server/referrals.test.ts
git commit -m "feat: add pure referral claim verification logic"
```

---

### Task 3: Zod schema additions

**Files:**
- Modify: `server/schemas.ts`

- [ ] **Step 1: Extend `invigilatorSchema` with payment fields**

Add these three properties inside the existing `invigilatorSchema` strict object (before `consentAccepted`):

```ts
  paymentMethod: z.enum(['bank', 'payoneer', 'wise', 'other']),
  accountHolder: shortText,
  accountNumber: z.string().trim().min(4).max(64).regex(/^[\p{L}\p{N} ./-]+$/u),
```

- [ ] **Step 2: Add optional `referredBy` to `applicationSchema`**

Add inside `applicationSchema` (after `skills`):

```ts
  referredBy: z.union([z.string().trim().regex(/^INV-\d{4}-[A-Z2-9]{10}$/), z.literal('')]).optional(),
```

- [ ] **Step 3: Add `referralClaimSchema`**

Add after `invigilatorSchema`:

```ts
export const referralClaimSchema = z.strictObject({
  invigilatorReference: z.string().trim().regex(/^INV-\d{4}-[A-Z2-9]{10}$/),
  email: z.email().max(254).transform((v) => v.toLowerCase()),
  applicationReferences: z.array(z.string().trim().regex(/^APP-\d{4}-[A-Z2-9]{10}$/)).min(1).max(50),
})
```

- [ ] **Step 4: Typecheck**

Run: `npx tsc -b`
Expected: clean (frontend form not updated yet — schema fields are server-side only until Task 7/8).

- [ ] **Step 5: Commit**

```bash
git add server/schemas.ts
git commit -m "feat: add referral and invigilator payment validation schemas"
```

---

### Task 4: Routes — invigilator payment storage + application referral link

**Files:**
- Modify: `server/index.ts` (`/api/invigilators` ~line 320; application INSERT ~line 288)

- [ ] **Step 1: Store encrypted account details in `/api/invigilators`**

Replace the INSERT in the `/api/invigilators` handler with:

```ts
  await query(`INSERT INTO invigilators (id,reference,full_name,email,phone,country,city,qualification,experience,availability,payment_method,account_holder,account_number_encrypted)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, [id, reference, parsed.data.fullName, parsed.data.email, parsed.data.phone,
    parsed.data.country, parsed.data.city, parsed.data.qualification, parsed.data.experience, parsed.data.availability,
    parsed.data.paymentMethod, parsed.data.accountHolder, encryptSensitive(parsed.data.accountNumber)])
```

(`encryptSensitive` is already imported for applications.)

- [ ] **Step 2: Resolve `referredBy` in the application-create handler**

Before the `INSERT INTO applications` (after `const slotNumber = ...`), add:

```ts
  let referredByInvigilatorId: string | null = null
  if (parsed.data.referredBy) {
    const invigilator = await queryOne('SELECT id FROM invigilators WHERE reference=$1', [parsed.data.referredBy]) as { id: string } | undefined
    if (!invigilator) {
      await cleanup([resumePath, identityPath, identityBackPath, profilePicturePath, otherDocumentPath])
      response.status(422).json({ error: 'Invigilator reference not found. Check the INV- code or leave it blank.' })
      return
    }
    referredByInvigilatorId = invigilator.id
  }
```

Then add `referred_by_invigilator_id` to the INSERT column list (after `whatsapp_secondary`), bump the placeholders to `$27`, and add `referredByInvigilatorId` to the values array in the matching position.

- [ ] **Step 3: Typecheck + boot**

Run: `npx tsc -b && npm run dev:api` (Ctrl+C after listen log)
Expected: clean typecheck, clean boot.

- [ ] **Step 4: Commit**

```bash
git add server/index.ts
git commit -m "feat: store invigilator payout details and candidate referral link"
```

---

### Task 5: Route — invigilator referral claim submission

**Files:**
- Modify: `server/index.ts` (add after the `/api/invigilators` handler)

- [ ] **Step 1: Add `POST /api/referrals`**

```ts
app.post('/api/referrals', publicLimiter, asyncRoute(async (request, response) => {
  const parsed = referralClaimSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'Check the invigilator reference, email, and APP- numbers.' }); return }
  const invigilator = await queryOne('SELECT id FROM invigilators WHERE reference=$1 AND email=$2',
    [parsed.data.invigilatorReference, parsed.data.email]) as { id: string } | undefined
  if (!invigilator) { response.status(404).json({ error: 'No invigilator matches that reference and email.' }); return }
  const references = [...new Set(parsed.data.applicationReferences)]
  let accepted = 0
  for (const reference of references) {
    const inserted = await query(`INSERT INTO referrals (id,invigilator_id,application_reference)
      VALUES ($1,$2,$3) ON CONFLICT (invigilator_id,application_reference) DO NOTHING`, [randomUUID(), invigilator.id, reference])
    accepted += inserted.rowCount ?? 0
  }
  await query(`INSERT INTO audit_logs (actor_type,action,entity_type,entity_id,metadata) VALUES ('invigilator','referrals.claimed','invigilator',$1,$2)`,
    [invigilator.id, JSON.stringify({ submitted: references.length, accepted })])
  response.status(201).json({ accepted, alreadySubmitted: references.length - accepted })
}))
```

Import `referralClaimSchema` in the schemas import line. `publicLimiter` is already imported. Note: `query` must return the pg result — check the helper; if it returns rows only, use the underlying pattern used elsewhere for `rowCount` (e.g. capture result of `pool.query`-style helper). Adjust to the actual helper signature.

- [ ] **Step 2: Typecheck + boot**

Run: `npx tsc -b`
Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add server/index.ts
git commit -m "feat: add referral claim submission endpoint"
```

---

### Task 6: Routes — admin invigilator summary, drill-down, one-click verify

**Files:**
- Modify: `server/index.ts` (admin section, near other `requireAdmin` routes)

- [ ] **Step 1: Add `GET /api/admin/invigilators` (roles: admin, reviewer)**

```ts
app.get('/api/admin/invigilators', requireAdmin('admin', 'reviewer'), asyncRoute(async (_request, response) => {
  const rows = await query(`SELECT i.id, i.reference, i.full_name AS "fullName", i.email, i.payment_method AS "paymentMethod",
      i.account_holder AS "accountHolder", i.account_number_encrypted AS "accountNumberEncrypted",
      COUNT(r.id) FILTER (WHERE r.status IS NOT NULL) AS "claimedTotal",
      COUNT(r.id) FILTER (WHERE r.status='verified') AS "verifiedCount",
      COUNT(r.id) FILTER (WHERE r.status='fake') AS "fakeCount",
      COUNT(r.id) FILTER (WHERE r.status='duplicate') AS "duplicateCount",
      COUNT(r.id) FILTER (WHERE r.status='claimed') AS "pendingCount"
    FROM invigilators i LEFT JOIN referrals r ON r.invigilator_id = i.id
    GROUP BY i.id ORDER BY "verifiedCount" DESC, i.created_at DESC`) as Array<Record<string, unknown>>
  response.json({ invigilators: rows.map((row) => ({
    id: row.id, reference: row.reference, fullName: row.fullName, email: row.email,
    paymentMethod: row.paymentMethod ?? null,
    accountHolder: row.accountHolder ?? null,
    accountNumberMasked: typeof row.accountNumberEncrypted === 'string' && row.accountNumberEncrypted
      ? `····${decryptSensitive(row.accountNumberEncrypted).slice(-4)}` : null,
    claimedTotal: Number(row.claimedTotal), verifiedCount: Number(row.verifiedCount),
    fakeCount: Number(row.fakeCount), duplicateCount: Number(row.duplicateCount), pendingCount: Number(row.pendingCount),
    amountOwedUsd: `${Number(row.verifiedCount)}.00`,
  })) })
}))
```

(`decryptSensitive` — add to the existing `./crypto.ts` import if absent. COUNT returns bigint→string in pg, hence `Number()`.)

- [ ] **Step 2: Add `POST /api/admin/referrals/verify` (one click, global recompute)**

```ts
app.post('/api/admin/referrals/verify', requireAdmin('admin', 'reviewer'), asyncRoute(async (request, response) => {
  const claims = (await query(`SELECT id, invigilator_id AS "invigilatorId", application_reference AS "applicationReference", created_at AS "createdAt" FROM referrals`)) as
    Array<{ id: string; invigilatorId: string; applicationReference: string; createdAt: Date }>
  const referenced = [...new Set(claims.map((c) => c.applicationReference))]
  const applications = new Map<string, { referredById: string | null }>()
  if (referenced.length) {
    const rows = (await query(`SELECT reference, referred_by_invigilator_id AS "referredById" FROM applications WHERE reference = ANY($1)`, [referenced])) as
      Array<{ reference: string; referredById: string | null }>
    for (const row of rows) applications.set(row.reference, { referredById: row.referredById })
  }
  const statuses = resolveClaimStatuses(claims, applications)
  let updated = 0
  for (const [id, status] of statuses) {
    const result = await query('UPDATE referrals SET status=$1 WHERE id=$2 AND status<>$1', [status, id])
    updated += result.rowCount ?? 0
  }
  await query(`INSERT INTO audit_logs (actor_type,action,entity_type,entity_id,metadata) VALUES ('admin','referrals.verified','referrals',$1,$2)`,
    [String(claims.length), JSON.stringify({ total: claims.length, updated })])
  response.json({ total: claims.length, updated })
}))
```

Import `resolveClaimStatuses` from `./referrals.ts`. Same `rowCount` caveat as Task 5 — match the actual `query` helper signature.

- [ ] **Step 3: Add `GET /api/admin/invigilators/:id/referrals` (drill-down)**

```ts
app.get('/api/admin/invigilators/:id/referrals', requireAdmin('admin', 'reviewer'), asyncRoute(async (request, response) => {
  const rows = await query(`SELECT r.application_reference AS "applicationReference", r.status, r.created_at AS "claimedAt",
      a.full_name AS "applicantName", a.status AS "applicationStatus"
    FROM referrals r LEFT JOIN applications a ON a.reference = r.application_reference
    WHERE r.invigilator_id=$1 ORDER BY r.created_at DESC`, [request.params.id])
  response.json({ referrals: rows })
}))
```

- [ ] **Step 4: Typecheck + boot**

Run: `npx tsc -b`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add server/index.ts
git commit -m "feat: add admin invigilator referral summary and one-click verification"
```

---

### Task 7: Frontend — invigilator page: payment fields + referral claim panel

**Files:**
- Modify: `src/pages/InvigilatorPage.tsx`

- [ ] **Step 1: Add payment fields to the registration form**

Inside the existing `field-grid` (after the availability field), add:

```tsx
        <label className="field">Payment method<select name="paymentMethod" required defaultValue=""><option value="" disabled>Select method</option><option value="bank">Bank account</option><option value="payoneer">Payoneer</option><option value="wise">Wise</option><option value="other">Other</option></select></label>
        <label className="field">Account holder name<input name="accountHolder" required maxLength={120} /></label>
        <label className="field field--full">Account / IBAN number<input name="accountNumber" required minLength={4} maxLength={64} placeholder="Where we send your referral earnings" /></label>
```

- [ ] **Step 2: Add the referral claim panel below the registration section**

Add a second component in the same file and render it under the form section:

```tsx
function ReferralClaimPanel() {
  const [result, setResult] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setResult('')
    const data = new FormData(event.currentTarget)
    const applicationReferences = String(data.get('applicationReferences') || '')
      .split(/[\s,]+/).map((item) => item.trim().toUpperCase()).filter(Boolean)
    try {
      const payload = { invigilatorReference: String(data.get('invigilatorReference') || '').toUpperCase(), email: data.get('email'), applicationReferences }
      const response = await api<{ accepted: number; alreadySubmitted: number }>('/api/referrals', jsonRequest(payload))
      setResult(`${response.accepted} new referral${response.accepted === 1 ? '' : 's'} recorded${response.alreadySubmitted ? `, ${response.alreadySubmitted} already submitted` : ''}. Each verified application earns $1.`)
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to submit referrals.') }
    finally { setBusy(false) }
  }
  return (
    <div className="container form-layout form-layout--compact referral-panel">
      <aside className="form-intro"><h2>Submit your referrals</h2><p>Recruited an applicant? Enter their application numbers below. Verified referrals earn $1 each. Applications are checked against our records — only genuine, matching applications are paid.</p></aside>
      <form className="application-form" onSubmit={submit}><fieldset><legend>Referral details</legend><div className="field-grid">
        <label className="field">Your invigilator reference<input name="invigilatorReference" required placeholder="INV-2026-XXXXXXXXXX" pattern="INV-\d{4}-[A-Za-z2-9]{10}" /></label>
        <label className="field">Your registered email<input name="email" type="email" required /></label>
        <label className="field field--full">Application numbers (one per line)<textarea name="applicationReferences" rows={4} required placeholder={'APP-2026-XXXXXXXXXX\nAPP-2026-YYYYYYYYYY'} /></label>
      </div></fieldset>
      {error && <div className="form-error" role="alert">{error}</div>}
      {result && <div className="form-success" role="status">{result}</div>}
      <button className="button button--wide" disabled={busy}>{busy ? 'Submitting...' : 'Submit referrals'}</button></form>
    </div>
  )
}
```

Render `<ReferralClaimPanel />` inside the page's outer `<section>` after the registration layout div. Also update the intro copy of the registration aside to mention the $1 referral program. If `styles.css` has no `.form-success`, add one in Task 11.

- [ ] **Step 3: Typecheck + lint**

Run: `npx tsc -b && npm run lint`
Expected: clean.

- [ ] **Step 4: Commit**

```bash
git add src/pages/InvigilatorPage.tsx
git commit -m "feat: invigilator payout details and referral submission panel"
```

---

### Task 8: Frontend — application form referral field

**Files:**
- Modify: `src/pages/ApplicationPage.tsx` (~line 115-120 "Education and experience" fieldset, payload build ~line 65)

- [ ] **Step 1: Add the optional field after the Skills input**

```tsx
          <label className="field field--full">Invigilator reference (optional)<input name="referredBy" pattern="INV-\d{4}-[A-Za-z2-9]{10}" placeholder="INV-2026-XXXXXXXXXX — if an invigilator referred you" /></label>
```

- [ ] **Step 2: Include it in the JSON payload only when filled**

Where the payload is assembled (near `payload.declarationAccepted = ...`), add:

```ts
    const referredBy = String(data.get('referredBy') || '').trim().toUpperCase()
    if (referredBy) payload.referredBy = referredBy
```

(Match the surrounding payload-building style; ensure the empty case sends nothing, since `referredBy` is optional server-side.)

- [ ] **Step 3: Typecheck + lint, commit**

Run: `npx tsc -b && npm run lint`

```bash
git add src/pages/ApplicationPage.tsx
git commit -m "feat: candidate-entered invigilator referral code on application form"
```

---

### Task 9: Frontend — admin Invigilators tab

**Files:**
- Modify: `src/pages/AdminPage.tsx` (tab bar ~line 158, tab body ~line 166, new `InvigilatorsTab` component)

- [ ] **Step 1: Add tab button and body branch**

Visible to `admin` and `reviewer` (same visibility as Applications). Add after the Applications button:

```tsx
        <button className={tab === 'invigilators' ? 'active' : ''} onClick={() => setTab('invigilators')}>Invigilators</button>
```

and in the body:

```tsx
        {tab === 'invigilators' && <InvigilatorsTab />}
```

- [ ] **Step 2: Implement `InvigilatorsTab`**

Follow the fetch/refresh idioms of the existing `ApplicationsTab` (same `api()` helper, same table/panel classes used elsewhere in the file). Shape:

```tsx
type InvigilatorSummary = {
  id: string; reference: string; fullName: string; email: string
  paymentMethod: string | null; accountHolder: string | null; accountNumberMasked: string | null
  claimedTotal: number; verifiedCount: number; fakeCount: number; duplicateCount: number; pendingCount: number
  amountOwedUsd: string
}
type ReferralRow = { applicationReference: string; status: string; claimedAt: string; applicantName: string | null; applicationStatus: string | null }

function InvigilatorsTab() {
  const [rows, setRows] = useState<InvigilatorSummary[]>([])
  const [detail, setDetail] = useState<{ invigilator: InvigilatorSummary; referrals: ReferralRow[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const load = useCallback(() => {
    void api<{ invigilators: InvigilatorSummary[] }>('/api/admin/invigilators').then((data) => setRows(data.invigilators)).catch(() => setMessage('Unable to load invigilators.'))
  }, [])
  useEffect(() => { load() }, [load])

  async function verifyAll() {
    setBusy(true); setMessage('')
    try {
      const result = await api<{ total: number; updated: number }>('/api/admin/referrals/verify', jsonRequest({}))
      setMessage(`Checked ${result.total} claims, ${result.updated} updated.`)
      load()
      if (detail) void openDetail(detail.invigilator)
    } catch { setMessage('Verification failed.') } finally { setBusy(false) }
  }

  async function openDetail(invigilator: InvigilatorSummary) {
    const data = await api<{ referrals: ReferralRow[] }>(`/api/admin/invigilators/${invigilator.id}/referrals`)
    setDetail({ invigilator, referrals: data.referrals })
  }

  return (
    <div>
      <div className="admin-toolbar">
        <button className="button" onClick={verifyAll} disabled={busy}>{busy ? 'Checking...' : 'Verify all referrals'}</button>
        {message && <span role="status">{message}</span>}
      </div>
      <table className="admin-table"><thead><tr><th>Name</th><th>Reference</th><th>Claimed</th><th>Verified</th><th>Fake</th><th>Duplicate</th><th>Pending</th><th>Owed (USD)</th><th>Payout</th><th /></tr></thead><tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <td>{row.fullName}<br /><small>{row.email}</small></td><td>{row.reference}</td>
            <td>{row.claimedTotal}</td><td>{row.verifiedCount}</td><td>{row.fakeCount}</td><td>{row.duplicateCount}</td><td>{row.pendingCount}</td>
            <td>${row.amountOwedUsd}</td>
            <td>{row.paymentMethod ? `${row.paymentMethod} ${row.accountNumberMasked ?? ''}` : '—'}</td>
            <td><button className="button button--small" onClick={() => void openDetail(row)}>Details</button></td>
          </tr>
        ))}
      </tbody></table>
      {detail && (
        <div className="detail-panel">
          <h3>Referrals — {detail.invigilator.fullName} ({detail.invigilator.reference})</h3>
          <table className="admin-table"><thead><tr><th>Application</th><th>Applicant</th><th>App status</th><th>Referral status</th><th>Claimed at</th></tr></thead><tbody>
            {detail.referrals.map((referral) => (
              <tr key={referral.applicationReference}>
                <td>{referral.applicationReference}</td><td>{referral.applicantName ?? 'Not found'}</td>
                <td>{referral.applicationStatus ?? '—'}</td>
                <td><span className={`status-chip status-${referral.status}`}>{referral.status}</span></td>
                <td>{new Date(referral.claimedAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody></table>
          <button className="button button--small" onClick={() => setDetail(null)}>Close</button>
        </div>
      )}
    </div>
  )
}
```

Adjust class names to the ones actually used in `AdminPage.tsx` tables (read the existing `ApplicationsTab` first and mirror it exactly).

- [ ] **Step 3: Typecheck + lint, commit**

Run: `npx tsc -b && npm run lint`

```bash
git add src/pages/AdminPage.tsx
git commit -m "feat: admin invigilators tab with one-click referral verification"
```

---

### Task 10: Frontend — WhatsApp floating button + partners section

**Files:**
- Create: `src/components/WhatsAppButton.tsx`
- Create: `src/components/PartnersSection.tsx`
- Modify: `src/App.tsx`, `src/pages/HomePage.tsx`

- [ ] **Step 1: `WhatsAppButton.tsx`**

```tsx
import { useEffect, useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { api } from '../lib/api'

export function WhatsAppButton() {
  const [number, setNumber] = useState('')
  useEffect(() => {
    void api<{ whatsapp: string | null }>('/api/support-contact')
      .then((data) => setNumber((data.whatsapp || '').replace(/[^0-9]/g, '')))
      .catch(() => setNumber(''))
  }, [])
  if (!number) return null
  const text = encodeURIComponent('Hello, I need help with the application portal.')
  return (
    <a className="whatsapp-fab" href={`https://wa.me/${number}?text=${text}`} target="_blank" rel="noreferrer" aria-label="Chat with support on WhatsApp">
      <MessageCircle size={26} /><span>Need help?</span>
    </a>
  )
}
```

Render in `App.tsx` next to `<AnnouncementPopup />` (also on the admin branch? No — applicant pages only, keep admin clean).

- [ ] **Step 2: `PartnersSection.tsx`**

```tsx
const PARTNERS = [
  'Prometric', 'Pearson VUE', 'Korn Ferry', 'NTS', 'CTSP',
  'VIPKid', 'Cambly', 'Clickworker', 'TELUS International', 'Amazon MTurk',
  'Concentrix', 'Appen', 'Foundever',
]

export function PartnersSection() {
  return (
    <section className="partners section" aria-label="Organizations">
      <div className="container">
        <p className="partners-eyebrow">Opportunities across leading assessment and outsourcing organizations</p>
        <ul className="partners-list">
          {PARTNERS.map((name) => <li key={name}>{name}</li>)}
        </ul>
      </div>
    </section>
  )
}
```

**Wording gate:** keep this neutral phrasing until the client confirms signed agreements; only then change to "working with". Render in `HomePage.tsx` between the jobs section and the process band.

- [ ] **Step 3: Typecheck + lint, commit**

Run: `npx tsc -b && npm run lint`

```bash
git add src/components/WhatsAppButton.tsx src/components/PartnersSection.tsx src/App.tsx src/pages/HomePage.tsx
git commit -m "feat: floating WhatsApp help button and partners section"
```

---

### Task 11: Design polish (CSS)

**Files:**
- Modify: `src/styles.css`

- [ ] **Step 1: Read `src/styles.css` fully; note the existing custom-property block and section classes.**

- [ ] **Step 2: Apply the polish within the existing token system**

Concrete changes (adapt property names to the file's actual tokens):

```css
/* Professional palette refresh — deep navy primary, slate neutrals */
:root {
  --color-primary: #14315d;
  --color-primary-strong: #0d2347;
  --color-accent: #1f7a5c;
  --surface-muted: #f4f6f9;
}

/* Hero: calmer band, stronger hierarchy */
.hero { background: linear-gradient(160deg, var(--color-primary-strong), var(--color-primary)); color: #fff; }
.hero-copy h1 { font-size: clamp(2rem, 4vw, 2.9rem); letter-spacing: -0.02em; line-height: 1.15; }

/* Job rows as cards */
.job-row { border: 1px solid #e3e8ef; border-radius: 10px; margin-bottom: 10px; transition: box-shadow .15s ease, transform .15s ease; }
.job-row:not(.job-row--head):hover { box-shadow: 0 6px 18px rgba(16, 42, 84, .10); transform: translateY(-1px); }

/* Section rhythm + eyebrow labels */
.section { padding-block: clamp(3rem, 7vw, 5rem); }
.partners { background: var(--surface-muted); }
.partners-eyebrow { text-transform: uppercase; letter-spacing: .12em; font-size: .78rem; color: #5b6675; text-align: center; margin-bottom: 1rem; }
.partners-list { display: flex; flex-wrap: wrap; gap: .6rem 1.4rem; justify-content: center; list-style: none; padding: 0; margin: 0; }
.partners-list li { font-weight: 600; color: #3c4a5d; opacity: .85; }

/* WhatsApp floating button */
.whatsapp-fab { position: fixed; right: 18px; bottom: 18px; z-index: 60; display: inline-flex; align-items: center; gap: .5rem;
  background: #25d366; color: #fff; padding: .7rem 1rem; border-radius: 999px; font-weight: 600; text-decoration: none;
  box-shadow: 0 8px 22px rgba(0,0,0,.22); }
.whatsapp-fab:hover { background: #1ebe58; }
@media (max-width: 600px) { .whatsapp-fab span { display: none; } .whatsapp-fab { padding: .8rem; } }

/* Referral panel + success note */
.referral-panel { margin-top: 2.5rem; padding-top: 2.5rem; border-top: 1px solid #e3e8ef; }
.form-success { background: #eefaf3; border: 1px solid #bfe8d2; color: #17603d; padding: .7rem .9rem; border-radius: 8px; }

/* Referral status chips (admin) */
.status-chip { padding: .15rem .55rem; border-radius: 999px; font-size: .78rem; font-weight: 600; text-transform: capitalize; }
.status-verified { background: #e5f6ec; color: #17603d; }
.status-fake { background: #fdecea; color: #a12622; }
.status-duplicate { background: #fff4e0; color: #8a5a00; }
.status-claimed { background: #eef2f8; color: #3c4a5d; }
```

If the file already defines conflicting tokens, adjust the existing values rather than redeclaring. Keep every existing class working — polish, not rewrite.

- [ ] **Step 3: Visual check in the browser preview**

Start dev server, load home page, invigilator page, admin page. Check: hero, job cards hover, partners strip, WhatsApp bubble (desktop + mobile width), status chips.

- [ ] **Step 4: Commit**

```bash
git add src/styles.css
git commit -m "style: professional design polish, partners strip, WhatsApp fab, status chips"
```

---

### Task 12: Full gate + manual verification checklist

- [ ] **Step 1: Full local gate**

Run: `npm run lint && npx tsc -b && npm test`
Expected: all clean/green.

- [ ] **Step 2: Manual end-to-end (route layer has no automated tests)**

With `docker compose up -d` + `npm run dev`:

1. Register invigilator with payment details → INV reference shown; DB row has `account_number_encrypted` starting `v1.`.
2. Apply as candidate WITH that INV code → application stores `referred_by_invigilator_id`.
3. Apply as second candidate WITHOUT a code.
4. Submit referral claims as the invigilator: both APP numbers + one fake `APP-2026-ZZZZZZZZZZ` → accepted count 3.
5. Admin → Invigilators tab → Verify all → expect: coded app `verified`, non-coded app `claimed`, fake `fake`; owed shows `$1.00`.
6. Re-run Verify → `updated: 0` (idempotent).
7. Second invigilator claims the non-coded APP → verify → later claim `duplicate`.
8. WhatsApp bubble: configure a WhatsApp number in admin messaging config → bubble appears, opens `wa.me` chat with prefilled text; remove number → bubble hidden.
9. Invalid INV code on application form → 422 message shown, uploads not persisted.

- [ ] **Step 3: Final commit if fixes were needed, then report results**

---

## Self-review notes

- Spec coverage: §1→Task 11, §2→Task 10, §3→Tasks 1/3/4, §4→Tasks 1/2/3/5/7/8, §5→Tasks 6/9, §6→Task 10, testing→Tasks 2/12. No gaps.
- `query` helper `rowCount` signature flagged in Tasks 5/6 — implementer must check `server/db.ts` helper return type and adapt (known unknown, called out explicitly).
- Type names consistent: `resolveClaimStatuses`, `ClaimInput`, `ReferralApplication` used in Tasks 2 and 6.
- Partner wording gate carried from spec into Task 10.
