import { useEffect, useState, type FormEvent } from 'react'
import { ShieldCheck, LogOut, KeyRound } from 'lucide-react'
import { api, jsonRequest, request } from '../lib/api'

type AdminMe = { email: string; role: string; mfaEnabled: boolean }
type AdminJob = { id: string; title: string; department: string; location: string; employmentType: string; description: string; active: boolean }
type AppRow = { id: string; reference: string; position: number | null; fullName: string; email: string; status: string; paymentStatus: string; submittedAt: string; jobTitle: string }
type AppDetail = AppRow & {
  phone: string; whatsappPrimary: string | null; whatsappSecondary: string | null
  nationality: string; country: string; city: string; identityIssuingCountry: string; identityDocumentType: string
  identityNumber: string | null; highestQualification: string; institution: string; yearsExperience: number
  skills: string | null; publicOutcomeConsent: boolean; customAnswers: Array<{ label: string; value: unknown }>
  rejectionReason: string | null; hasResume: boolean; hasIdentityDoc: boolean; hasIdentityBack: boolean; hasProfilePicture: boolean; hasOtherDocument: boolean
}
type JobQuestion = { id: string; label: string; fieldType: string; options: string[] | null; required: boolean }
type AuditEvent = { id: number; actorType: string; actorId: string | null; action: string; entityType: string; entityId: string; metadata: string | null; createdAt: string }
type InvigilatorSummary = {
  id: string; reference: string; fullName: string; email: string
  paymentMethod: string | null; accountHolder: string | null; accountNumberMasked: string | null
  claimedTotal: number; verifiedCount: number; fakeCount: number; duplicateCount: number; pendingCount: number
  amountOwedUsd: string
}
type ReferralRow = { applicationReference: string; status: string; claimedAt: string; applicantName: string | null; applicationStatus: string | null }
type ComplaintRow = {
  id: string; reference: string; name: string; email: string; whatsapp: string | null
  applicationReference: string | null; category: string; preferredReply: string; message: string
  status: string; adminResponse: string | null; submittedAt: string; updatedAt: string
}

const STATUSES = ['payment_pending', 'submitted', 'under_review', 'accepted', 'rejected']
const humanize = (value: string) => value.replaceAll('_', ' ')

export function AdminPage() {
  const [me, setMe] = useState<AdminMe | null>(null)
  const [ready, setReady] = useState(false)
  const reload = () => api<AdminMe>('/api/admin/me').then(setMe).catch(() => setMe(null))
  useEffect(() => { void reload().finally(() => setReady(true)) }, [])
  const signOut = async () => { await api('/api/admin/logout', jsonRequest({})).catch(() => undefined); setMe(null) }

  if (!ready) return <div className="admin-shell"><p style={{ padding: 28 }}>Loading…</p></div>
  if (!me) return <AdminLogin onSignedIn={setMe} />
  if (!me.mfaEnabled) return <EnrollMfa me={me} onEnrolled={reload} onSignOut={signOut} />
  return <AdminDashboard me={me} onSignOut={signOut} onSessionEnded={() => setMe(null)} />
}

function AdminLogin({ onSignedIn }: { onSignedIn: (me: AdminMe) => void }) {
  const [step, setStep] = useState<'password' | 'mfa'>('password')
  const [creds, setCreds] = useState({ email: '', password: '' })
  const [useRecovery, setUseRecovery] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function login(body: Record<string, string>) {
    const response = await fetch('/api/auth/login', jsonRequest(body))
    const data = await response.json().catch(() => ({})) as { error?: string; mfaRequired?: boolean }
    return { ok: response.ok, data }
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    setCreds({ email: values.email, password: values.password })
    try {
      const { ok, data } = await login({ email: values.email, password: values.password })
      if (ok) { onSignedIn(await api<AdminMe>('/api/admin/me')); return }
      if (data.mfaRequired) { setStep('mfa'); setError('') }
      else setError(data.error ?? 'Unable to sign in.')
    } catch { setError('Unable to sign in.') } finally { setBusy(false) }
  }

  async function submitMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    const body: Record<string, string> = { email: creds.email, password: creds.password }
    if (useRecovery) body.recoveryCode = values.code; else body.totp = values.code
    try {
      const { ok, data } = await login(body)
      if (ok) { onSignedIn(await api<AdminMe>('/api/admin/me')); return }
      setError(data.error ?? 'Invalid code.')
    } catch { setError('Unable to verify code.') } finally { setBusy(false) }
  }

  return (
    <div className="admin-shell admin-login"><div className="admin-login-card">
      <ShieldCheck size={44} />
      <h1>Administrator sign in</h1>
      {step === 'password' ? (
        <form className="compact-form" onSubmit={submitPassword}>
          <label className="field">Email<input name="email" type="email" required /></label>
          <label className="field">Password<input name="password" type="password" required /></label>
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="button" disabled={busy}>{busy ? 'Signing in…' : 'Continue'}</button>
        </form>
      ) : (
        <form className="compact-form" onSubmit={submitMfa}>
          <p>{useRecovery ? 'Enter one of your recovery codes.' : 'Enter the 6-digit code from your authenticator app.'}</p>
          <label className="field">{useRecovery ? 'Recovery code' : 'Authenticator code'}
            <input name="code" inputMode={useRecovery ? 'text' : 'numeric'} autoComplete="one-time-code" autoFocus required />
          </label>
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="button" disabled={busy}>{busy ? 'Verifying…' : 'Verify'}</button>
          <button type="button" className="text-link" onClick={() => { setUseRecovery(!useRecovery); setError('') }}>
            {useRecovery ? 'Use authenticator app instead' : 'Use a recovery code instead'}
          </button>
        </form>
      )}
    </div></div>
  )
}

function EnrollMfa({ me, onEnrolled, onSignOut }: { me: AdminMe; onEnrolled: () => void; onSignOut: () => void }) {
  const [setup, setSetup] = useState<{ secret: string; otpauthUri: string } | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { void api<{ secret: string; otpauthUri: string }>('/api/admin/2fa/setup', jsonRequest({})).then(setSetup).catch((c: Error) => setError(c.message)) }, [])

  async function enable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    const body: Record<string, string> = { code: values.code }
    if (values.recoveryEmail) body.recoveryEmail = values.recoveryEmail
    try { setCodes((await api<{ recoveryCodes: string[] }>('/api/admin/2fa/enable', jsonRequest(body))).recoveryCodes) }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to enable 2FA.') } finally { setBusy(false) }
  }

  return (
    <div className="admin-shell admin-login"><div className="admin-login-card admin-enroll">
      <KeyRound size={44} />
      <h1>Set up two-factor authentication</h1>
      <p>2FA is required for administrator accounts ({me.email}).</p>
      {codes ? (
        <>
          <div className="form-error" role="status" style={{ color: 'var(--navy)' }}>Save these recovery codes now. Each works once and they will not be shown again.</div>
          <ul className="recovery-codes">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
          <button className="button" onClick={onEnrolled}>I have saved my recovery codes — continue</button>
        </>
      ) : (
        <>
          {error && <div className="form-error" role="alert">{error}</div>}
          {setup && <>
            <p>Add this account to your authenticator app (Google Authenticator, Authy, 1Password):</p>
            <p className="mfa-secret">Secret: <code>{setup.secret}</code></p>
            <p className="mfa-uri"><a href={setup.otpauthUri}>Open in authenticator app</a></p>
            <form className="compact-form" onSubmit={enable}>
              <label className="field">6-digit code<input name="code" inputMode="numeric" autoComplete="one-time-code" required /></label>
              <label className="field">Backup recovery email (optional)<input name="recoveryEmail" type="email" /></label>
              <button className="button" disabled={busy}>{busy ? 'Verifying…' : 'Enable 2FA'}</button>
            </form>
          </>}
        </>
      )}
      <button type="button" className="text-link" onClick={onSignOut}>Sign out</button>
    </div></div>
  )
}

function AdminDashboard({ me, onSignOut, onSessionEnded }: { me: AdminMe; onSignOut: () => void; onSessionEnded: () => void }) {
  const [tab, setTab] = useState<'applications' | 'invigilators' | 'complaints' | 'jobs' | 'announcements' | 'config' | 'audit' | 'security'>('applications')
  const isAdmin = me.role === 'admin'
  const canReview = me.role === 'admin' || me.role === 'reviewer'
  const canConfigPayments = me.role === 'admin' || me.role === 'payment_staff'
  const tabTitles = { applications: 'Application operations', invigilators: 'Invigilator referrals', complaints: 'Complaint support queue', jobs: 'Job management', announcements: 'Announcements', config: 'Portal configuration', audit: 'Audit log', security: 'Account security' }
  return (
    <div className="admin-shell">
      <header className="admin-topbar">
        <div className="admin-brand"><ShieldCheck /> <strong>Career Portal</strong><span>Admin</span></div>
        <div className="admin-user"><span>{me.email} · {me.role}</span><button className="button button--small" onClick={onSignOut}><LogOut size={16} /> Sign out</button></div>
      </header>
      <nav className="admin-tabs">
        <button className={tab === 'applications' ? 'active' : ''} onClick={() => setTab('applications')}>Applications</button>
        <button className={tab === 'invigilators' ? 'active' : ''} onClick={() => setTab('invigilators')}>Invigilators</button>
        {canReview && <button className={tab === 'complaints' ? 'active' : ''} onClick={() => setTab('complaints')}>Complaints</button>}
        {isAdmin && <button className={tab === 'jobs' ? 'active' : ''} onClick={() => setTab('jobs')}>Jobs</button>}
        {isAdmin && <button className={tab === 'announcements' ? 'active' : ''} onClick={() => setTab('announcements')}>Announcements</button>}
        {canConfigPayments && <button className={tab === 'config' ? 'active' : ''} onClick={() => setTab('config')}>Config</button>}
        {isAdmin && <button className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}>Audit log</button>}
        <button className={tab === 'security' ? 'active' : ''} onClick={() => setTab('security')}>Security</button>
      </nav>
      <main className="admin-main">
        <div className="admin-page-heading"><div><span>Operations workspace</span><h1>{tabTitles[tab]}</h1></div><p>Signed in as {me.email}</p></div>
        {tab === 'applications' && <ApplicationsTab />}
        {tab === 'invigilators' && <InvigilatorsTab />}
        {tab === 'complaints' && canReview && <ComplaintsTab />}
        {tab === 'jobs' && isAdmin && <JobsTab />}
        {tab === 'announcements' && isAdmin && <AnnouncementsTab />}
        {tab === 'config' && canConfigPayments && <ConfigTab role={me.role} />}
        {tab === 'audit' && isAdmin && <AuditTab />}
        {tab === 'security' && <SecurityTab onSessionEnded={onSessionEnded} />}
      </main>
    </div>
  )
}

function SecurityTab({ onSessionEnded }: { onSessionEnded: () => void }) {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function revokeAll() {
    if (!window.confirm('Sign out of every device, including this one?')) return
    try { await api('/api/admin/sessions/revoke-all', jsonRequest({})); onSessionEnded() }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to revoke sessions.') }
  }
  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    try {
      await api('/api/admin/change-password', request('POST', { currentPassword: values.currentPassword, newPassword: values.newPassword }))
      setMessage('Password changed. All sessions were revoked — sign in again.')
      setTimeout(onSessionEnded, 1500)
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to change password.') } finally { setBusy(false) }
  }

  return (
    <div className="admin-security">
      <section className="admin-detail">
        <h2>Change password</h2>
        <p className="admin-detail-ref">Changing your password signs out all active sessions.</p>
        <form className="compact-form" onSubmit={changePassword}>
          <label className="field">Current password<input name="currentPassword" type="password" required /></label>
          <label className="field">New password (min 12 characters)<input name="newPassword" type="password" minLength={12} required /></label>
          {message && <div className="info-message" role="status">{message}</div>}
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="button" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
        </form>
      </section>
      <section className="admin-detail">
        <h2>Active sessions</h2>
        <p className="admin-detail-ref">If you suspect your account is compromised, revoke every session immediately.</p>
        <button className="button button--ghost" onClick={revokeAll}>Revoke all sessions</button>
      </section>
    </div>
  )
}

function ApplicationsTab() {
  const [jobs, setJobs] = useState<AdminJob[]>([])
  const [rows, setRows] = useState<AppRow[]>([])
  const [filters, setFilters] = useState({ job: '', status: '', q: '' })
  const [selected, setSelected] = useState<AppDetail | null>(null)
  const [error, setError] = useState('')

  useEffect(() => { void api<{ jobs: AdminJob[] }>('/api/admin/jobs').then((d) => setJobs(d.jobs)).catch(() => undefined) }, [])
  async function load() {
    setError('')
    const params = new URLSearchParams()
    if (filters.job) params.set('job', filters.job)
    if (filters.status) params.set('status', filters.status)
    if (filters.q) params.set('q', filters.q)
    try { setRows((await api<{ applications: AppRow[] }>(`/api/admin/applications?${params.toString()}`)).applications) }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to load applications.') }
  }
  useEffect(() => { void load() }, [filters.job, filters.status]) // eslint-disable-line react-hooks/exhaustive-deps

  async function openDetail(id: string) {
    try { setSelected((await api<{ application: AppDetail }>(`/api/admin/applications/${id}`)).application) }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to load application.') }
  }
  async function decide(id: string, action: 'accept' | 'reject') {
    try {
      if (action === 'reject') {
        const reason = window.prompt('Reason for rejection (required):')?.trim()
        if (!reason) return
        await api(`/api/admin/applications/${id}/reject`, jsonRequest({ reason }))
      } else {
        await api(`/api/admin/applications/${id}/accept`, jsonRequest({}))
      }
      await openDetail(id); await load()
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to update application.') }
  }

  return (
    <div className="admin-grid">
      <section>
        <div className="admin-filters">
          <select value={filters.job} onChange={(e) => setFilters({ ...filters, job: e.target.value })}>
            <option value="">All jobs</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
          </select>
          <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
            <option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
          </select>
          <form onSubmit={(e) => { e.preventDefault(); void load() }}>
            <input placeholder="Search name, email, reference" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
          </form>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <table className="admin-table">
          <thead><tr><th>#</th><th>Reference</th><th>Name</th><th>Role</th><th>Status</th><th>Payment</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} onClick={() => void openDetail(r.id)} className={selected?.id === r.id ? 'selected' : ''}>
                <td>{r.position ?? '—'}</td><td>{r.reference}</td><td>{r.fullName}</td><td>{r.jobTitle}</td>
                <td><span className={`pill pill--${r.status}`}>{humanize(r.status)}</span></td><td>{r.paymentStatus}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="admin-empty">No applications match those filters.</td></tr>}
          </tbody>
        </table>
      </section>
      <aside className="admin-detail">
        {selected ? <>
          <h2>{selected.fullName}</h2>
          <p className="admin-detail-ref">#{selected.position ?? '—'} · {selected.reference} · {selected.jobTitle}</p>
          <dl>
            <div><dt>Status</dt><dd>{humanize(selected.status)}</dd></div>
            <div><dt>Payment</dt><dd>{selected.paymentStatus}</dd></div>
            <div><dt>Email</dt><dd>{selected.email}</dd></div>
            <div><dt>Phone</dt><dd>{selected.phone}</dd></div>
            <div><dt>WhatsApp</dt><dd>{selected.whatsappPrimary ?? '—'}{selected.whatsappSecondary ? ` · ${selected.whatsappSecondary}` : ''}</dd></div>
            <div><dt>Location</dt><dd>{selected.city}, {selected.country}</dd></div>
            <div><dt>Nationality</dt><dd>{selected.nationality}</dd></div>
            <div><dt>Identity</dt><dd>{humanize(selected.identityDocumentType)} · {selected.identityIssuingCountry} · {selected.identityNumber ?? '—'}</dd></div>
            <div><dt>Education</dt><dd>{selected.highestQualification}, {selected.institution}</dd></div>
            <div><dt>Experience</dt><dd>{selected.yearsExperience} yrs</dd></div>
            {selected.skills && <div><dt>Skills</dt><dd>{selected.skills}</dd></div>}
            <div><dt>Public outcome</dt><dd>{selected.publicOutcomeConsent ? 'Consented' : 'Private'}</dd></div>
            {selected.customAnswers.map((a, i) => <div key={i}><dt>{a.label}</dt><dd>{String(a.value)}</dd></div>)}
            {selected.rejectionReason && <div><dt>Reject reason</dt><dd>{selected.rejectionReason}</dd></div>}
          </dl>
          <div className="admin-docs">
            {selected.hasResume && <a className="text-link" href={`/api/admin/applications/${selected.id}/documents/resume`}>Download resume</a>}
            {selected.hasIdentityDoc && <a className="text-link" href={`/api/admin/applications/${selected.id}/documents/identity`}>Download ID (front)</a>}
            {selected.hasIdentityBack && <a className="text-link" href={`/api/admin/applications/${selected.id}/documents/identityback`}>Download ID (back)</a>}
            {selected.hasProfilePicture && <a className="text-link" href={`/api/admin/applications/${selected.id}/documents/profile`}>Download profile picture</a>}
            {selected.hasOtherDocument && <a className="text-link" href={`/api/admin/applications/${selected.id}/documents/other`}>Download other document</a>}
          </div>
          <div className="admin-actions">
            <button className="button" disabled={selected.status === 'payment_pending'} onClick={() => void decide(selected.id, 'accept')}>Accept</button>
            <button className="button button--ghost" disabled={selected.status === 'payment_pending'} onClick={() => void decide(selected.id, 'reject')}>Reject</button>
          </div>
        </> : <p className="admin-empty">Select an application to review.</p>}
      </aside>
    </div>
  )
}

function InvigilatorsTab() {
  const [rows, setRows] = useState<InvigilatorSummary[]>([])
  const [detail, setDetail] = useState<{ invigilator: InvigilatorSummary; referrals: ReferralRow[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function load(): Promise<InvigilatorSummary[]> {
    setError('')
    try {
      const nextRows = (await api<{ invigilators: InvigilatorSummary[] }>('/api/admin/invigilators')).invigilators
      setRows(nextRows)
      return nextRows
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to load invigilators.')
      return []
    }
  }
  useEffect(() => { void load() }, [])

  async function openDetail(invigilator: InvigilatorSummary) {
    try {
      const data = await api<{ referrals: ReferralRow[] }>(`/api/admin/invigilators/${invigilator.id}/referrals`)
      setDetail({ invigilator, referrals: data.referrals })
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to load referrals.') }
  }

  async function verifyAll() {
    setBusy(true); setMessage('')
    try {
      const result = await api<{ total: number; updated: number }>('/api/admin/referrals/verify', jsonRequest({}))
      setMessage(`Checked ${result.total} claim${result.total === 1 ? '' : 's'}, ${result.updated} updated.`)
      const nextRows = await load()
      if (detail) await openDetail(nextRows.find((row) => row.id === detail.invigilator.id) ?? detail.invigilator)
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Verification failed.') }
    finally { setBusy(false) }
  }

  async function verifyAndOpen(invigilator: InvigilatorSummary) {
    setBusy(true); setMessage(''); setError('')
    try {
      const result = await api<{ total: number; updated: number }>('/api/admin/referrals/verify', jsonRequest({}))
      const nextRows = await load()
      const refreshed = nextRows.find((row) => row.id === invigilator.id) ?? invigilator
      setMessage(`Verification complete: ${result.total} claim${result.total === 1 ? '' : 's'} checked.`)
      await openDetail(refreshed)
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Verification failed.') }
    finally { setBusy(false) }
  }

  const totals = rows.reduce((summary, row) => ({
    submitted: summary.submitted + row.claimedTotal,
    verified: summary.verified + row.verifiedCount,
    pending: summary.pending + row.pendingCount,
    flagged: summary.flagged + row.fakeCount + row.duplicateCount,
    owed: summary.owed + Number(row.amountOwedUsd),
  }), { submitted: 0, verified: 0, pending: 0, flagged: 0, owed: 0 })

  return (
    <div className="admin-grid">
      <section>
        <div className="admin-metrics">
          <article><span>Registered</span><strong>{rows.length}</strong></article>
          <article><span>Submitted</span><strong>{totals.submitted}</strong></article>
          <article><span>Verified</span><strong>{totals.verified}</strong></article>
          <article><span>Pending</span><strong>{totals.pending}</strong></article>
          <article><span>Flagged</span><strong>{totals.flagged}</strong></article>
          <article><span>Amount owed</span><strong>${totals.owed.toFixed(2)}</strong></article>
        </div>
        <div className="admin-verification-note"><ShieldCheck size={18} /><span><strong>Database-backed verification</strong> Application numbers are matched against real portal applications before rewards are approved.</span></div>
        <div className="admin-filters">
          <button className="button" onClick={verifyAll} disabled={busy}>{busy ? 'Checking…' : 'Verify all submissions'}</button>
          {message && <span className="info-message" role="status">{message}</span>}
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <table className="admin-table">
          <thead><tr><th>Name</th><th>Reference</th><th>Claimed</th><th>Verified</th><th>Fake</th><th>Dup</th><th>Pending</th><th>Owed</th><th>Payout</th><th></th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.fullName}<br /><small>{row.email}</small></td>
                <td>{row.reference}</td>
                <td>{row.claimedTotal}</td><td>{row.verifiedCount}</td><td>{row.fakeCount}</td><td>{row.duplicateCount}</td><td>{row.pendingCount}</td>
                <td>${row.amountOwedUsd}</td>
                <td>{row.paymentMethod ? `${row.paymentMethod} ${row.accountNumberMasked ?? ''}` : '—'}</td>
                <td><button className="button button--small" disabled={busy} onClick={() => void verifyAndOpen(row)}>Verify &amp; view</button></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={10} className="admin-empty">No invigilators registered yet.</td></tr>}
          </tbody>
        </table>
      </section>
      {detail && (
        <section className="admin-detail">
          <h2>Referrals — {detail.invigilator.fullName}</h2>
          <p className="admin-detail-ref">{detail.invigilator.reference} · verified {detail.invigilator.verifiedCount} · owed ${detail.invigilator.amountOwedUsd}</p>
          <table className="admin-table">
            <thead><tr><th>Application</th><th>Applicant</th><th>App status</th><th>Referral</th><th>Claimed</th></tr></thead>
            <tbody>
              {detail.referrals.map((referral) => (
                <tr key={referral.applicationReference}>
                  <td>{referral.applicationReference}</td>
                  <td>{referral.applicantName ?? 'Not found'}</td>
                  <td>{referral.applicationStatus ? humanize(referral.applicationStatus) : '—'}</td>
                  <td><span className={`pill pill--${referral.status}`}>{referral.status}</span></td>
                  <td>{new Date(referral.claimedAt).toLocaleDateString()}</td>
                </tr>
              ))}
              {!detail.referrals.length && <tr><td colSpan={5} className="admin-empty">No referral claims.</td></tr>}
            </tbody>
          </table>
          <button className="button button--small" onClick={() => setDetail(null)}>Close</button>
        </section>
      )}
    </div>
  )
}

function ComplaintsTab() {
  const [rows, setRows] = useState<ComplaintRow[]>([])
  const [status, setStatus] = useState('')
  const [selected, setSelected] = useState<ComplaintRow | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function load() {
    setError('')
    try {
      const query = status ? `?status=${encodeURIComponent(status)}` : ''
      setRows((await api<{ complaints: ComplaintRow[] }>(`/api/admin/complaints${query}`)).complaints)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to load complaints.')
    }
  }

  useEffect(() => { void load() }, [status]) // eslint-disable-line react-hooks/exhaustive-deps

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    setBusy(true); setError(''); setMessage('')
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    try {
      await api(`/api/admin/complaints/${selected.id}`, request('PATCH', {
        status: values.status,
        adminResponse: values.adminResponse,
      }))
      const updated = { ...selected, status: values.status, adminResponse: values.adminResponse, updatedAt: new Date().toISOString() }
      setSelected(updated)
      setMessage('Complaint updated. Candidate notification was triggered.')
      await load()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to update complaint.')
    } finally { setBusy(false) }
  }

  return (
    <div className="admin-grid">
      <section>
        <div className="admin-filters">
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All complaint statuses</option>
            <option value="new">New</option><option value="in_review">In review</option>
            <option value="resolved">Resolved</option><option value="closed">Closed</option>
          </select>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <table className="admin-table">
          <thead><tr><th>Reference</th><th>Name</th><th>Category</th><th>Status</th><th>Submitted</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className={selected?.id === row.id ? 'selected' : ''} onClick={() => { setSelected(row); setMessage('') }}>
                <td>{row.reference}</td><td>{row.name}<br /><small>{row.email}</small></td>
                <td>{humanize(row.category)}</td><td><span className={`pill pill--${row.status}`}>{humanize(row.status)}</span></td>
                <td>{new Date(row.submittedAt).toLocaleDateString()}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="admin-empty">No complaints match this filter.</td></tr>}
          </tbody>
        </table>
      </section>
      <aside className="admin-detail">
        {selected ? <>
          <h2>{selected.reference}</h2>
          <p className="admin-detail-ref">{humanize(selected.category)} · prefers {humanize(selected.preferredReply)}</p>
          <dl>
            <div><dt>Name</dt><dd>{selected.name}</dd></div><div><dt>Email</dt><dd>{selected.email}</dd></div>
            <div><dt>WhatsApp</dt><dd>{selected.whatsapp ?? '—'}</dd></div>
            <div><dt>Application</dt><dd>{selected.applicationReference ?? '—'}</dd></div>
            <div><dt>Submitted</dt><dd>{new Date(selected.submittedAt).toLocaleString()}</dd></div>
          </dl>
          <div className="complaint-admin-message"><strong>Complaint</strong><p>{selected.message}</p></div>
          <form className="compact-form" onSubmit={save} key={`${selected.id}-${selected.updatedAt}`}>
            <label className="field">Status<select name="status" defaultValue={selected.status}>
              <option value="new">New</option><option value="in_review">In review</option>
              <option value="resolved">Resolved</option><option value="closed">Closed</option>
            </select></label>
            <label className="field">Response to complainant<textarea name="adminResponse" rows={5} maxLength={2000} defaultValue={selected.adminResponse ?? ''} /></label>
            {message && <div className="info-message" role="status">{message}</div>}
            <button className="button" disabled={busy}>{busy ? 'Saving...' : 'Save and notify'}</button>
          </form>
        </> : <p className="admin-empty">Select a complaint to review.</p>}
      </aside>
    </div>
  )
}

function JobsTab() {
  const [jobs, setJobs] = useState<AdminJob[]>([])
  const [editing, setEditing] = useState<AdminJob | null>(null)
  const [error, setError] = useState('')
  async function load() { try { setJobs((await api<{ jobs: AdminJob[] }>('/api/admin/jobs')).jobs) } catch (c) { setError(c instanceof Error ? c.message : 'Unable to load jobs.') } }
  useEffect(() => { void load() }, [])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('')
    const v = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    const body = { title: v.title, department: v.department, location: v.location, employmentType: v.employmentType, description: v.description, active: v.active === 'on' }
    try {
      if (editing) await api(`/api/admin/jobs/${editing.id}`, request('PATCH', body))
      else await api('/api/admin/jobs', jsonRequest(body))
      setEditing(null); event.currentTarget.reset(); await load()
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to save job.') }
  }
  async function remove(id: string) {
    if (!window.confirm('Delete or deactivate this job?')) return
    try { await api(`/api/admin/jobs/${id}`, request('DELETE')); await load() }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to delete job.') }
  }

  return (
    <div className="admin-grid">
      <section>
        {error && <div className="form-error" role="alert">{error}</div>}
        <table className="admin-table">
          <thead><tr><th>Title</th><th>Department</th><th>Location</th><th>Active</th><th /></tr></thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.id}>
                <td>{j.title}</td><td>{j.department}</td><td>{j.location}</td><td>{j.active ? 'Yes' : 'No'}</td>
                <td><button className="text-link" onClick={() => setEditing(j)}>Edit</button> <button className="text-link" onClick={() => void remove(j.id)}>Delete</button></td>
              </tr>
            ))}
            {!jobs.length && <tr><td colSpan={5} className="admin-empty">No jobs yet.</td></tr>}
          </tbody>
        </table>
      </section>
      <aside className="admin-detail">
        <h2>{editing ? 'Edit job' : 'Create job'}</h2>
        <form className="compact-form" onSubmit={save} key={editing?.id ?? 'new'}>
          <label className="field">Title<input name="title" defaultValue={editing?.title} maxLength={120} required /></label>
          <label className="field">Department<input name="department" defaultValue={editing?.department} maxLength={120} required /></label>
          <label className="field">Location<input name="location" defaultValue={editing?.location} maxLength={120} required /></label>
          <label className="field">Employment type<input name="employmentType" defaultValue={editing?.employmentType} maxLength={120} required /></label>
          <label className="field">Description<textarea name="description" defaultValue={editing?.description} rows={4} maxLength={4000} required /></label>
          <label className="admin-checkbox"><input name="active" type="checkbox" defaultChecked={editing ? editing.active : true} /> Open for applications</label>
          <div className="admin-actions">
            <button className="button">{editing ? 'Save changes' : 'Create job'}</button>
            {editing && <button type="button" className="button button--ghost" onClick={() => setEditing(null)}>Cancel</button>}
          </div>
        </form>
        {editing && <QuestionsManager jobId={editing.id} />}
      </aside>
    </div>
  )
}

function QuestionsManager({ jobId }: { jobId: string }) {
  const [questions, setQuestions] = useState<JobQuestion[]>([])
  const [fieldType, setFieldType] = useState('text')
  const [error, setError] = useState('')
  async function load() { try { setQuestions((await api<{ questions: JobQuestion[] }>(`/api/admin/jobs/${jobId}/questions`)).questions) } catch (c) { setError(c instanceof Error ? c.message : 'Unable to load questions.') } }
  useEffect(() => { void load() }, [jobId]) // eslint-disable-line react-hooks/exhaustive-deps
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('')
    const v = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    const body: Record<string, unknown> = { label: v.label, fieldType: v.fieldType, required: v.required === 'on' }
    if (v.fieldType === 'select') body.options = (v.options ?? '').split(',').map((o) => o.trim()).filter(Boolean)
    try { await api(`/api/admin/jobs/${jobId}/questions`, jsonRequest(body)); event.currentTarget.reset(); setFieldType('text'); await load() }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to add question.') }
  }
  async function remove(id: string) {
    try { await api(`/api/admin/questions/${id}`, request('DELETE')); await load() } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to remove.') }
  }
  return (
    <div className="admin-questions">
      <h3>Custom questions for this role</h3>
      {error && <div className="form-error" role="alert">{error}</div>}
      <ul className="question-list">
        {questions.map((q) => <li key={q.id}><span>{q.label} <small>({q.fieldType}{q.required ? ', required' : ''})</small></span><button className="text-link" onClick={() => void remove(q.id)}>Remove</button></li>)}
        {!questions.length && <li className="admin-empty">No custom questions.</li>}
      </ul>
      <form className="compact-form" onSubmit={add}>
        <label className="field">Question label<input name="label" maxLength={160} required /></label>
        <label className="field">Type<select name="fieldType" value={fieldType} onChange={(e) => setFieldType(e.target.value)}><option value="text">Text</option><option value="number">Number</option><option value="select">Select</option><option value="checkbox">Checkbox</option></select></label>
        {fieldType === 'select' && <label className="field">Options (comma-separated)<input name="options" placeholder="Yes, No, Maybe" /></label>}
        <label className="admin-checkbox"><input name="required" type="checkbox" /> Required</label>
        <button className="button button--small">Add question</button>
      </form>
    </div>
  )
}

function AuditTab() {
  const [events, setEvents] = useState<AuditEvent[]>([])
  const [error, setError] = useState('')
  useEffect(() => { void api<{ events: AuditEvent[] }>('/api/admin/audit').then((d) => setEvents(d.events)).catch((c) => setError(c instanceof Error ? c.message : 'Unable to load audit log.')) }, [])
  return (
    <div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <table className="admin-table">
        <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th></tr></thead>
        <tbody>
          {events.map((e) => (
            <tr key={e.id}>
              <td>{new Date(e.createdAt).toLocaleString()}</td>
              <td>{e.actorType}{e.actorId ? ` · ${e.actorId.slice(0, 8)}` : ''}</td>
              <td>{e.action}</td><td>{e.entityType} · {e.entityId.slice(0, 8)}</td>
            </tr>
          ))}
          {!events.length && <tr><td colSpan={4} className="admin-empty">No audit events yet.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

type PaymentProviderCfg = { provider: string; enabled: boolean; mode: string }
type MessagingEntry = { id: string; channel: string; purpose: string; value: string; active: boolean }
type AdminAnnouncement = { id: string; title: string; body: string; linkUrl: string | null; enabled: boolean; startsAt: string | null; endsAt: string | null; updatedAt: string }

function ConfigTab({ role }: { role: string }) {
  const [fee, setFee] = useState({ amount: '', currency: 'USD' })
  const [providers, setProviders] = useState<PaymentProviderCfg[]>([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    void api<{ fee: { amount: string; currency: string }; providers: PaymentProviderCfg[] }>('/api/admin/config/payments')
      .then((d) => { setFee(d.fee); setProviders(d.providers) }).catch((c: Error) => setError(c.message))
  }, [])
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage(''); setError('')
    try {
      await api('/api/admin/config/payments', request('PUT', { fee, providers: providers.map((p) => ({ provider: p.provider, enabled: p.enabled, mode: p.mode })) }))
      setMessage('Payment configuration saved.')
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to save configuration.') }
  }
  return (
    <div className="admin-security">
      <section className="admin-detail">
        <h2>Payment configuration</h2>
        <p className="admin-detail-ref">Provider API keys and webhook secrets stay in server environment variables — never entered here.</p>
        <form className="compact-form" onSubmit={save}>
          <div className="admin-actions">
            <label className="field">Fee amount<input value={fee.amount} onChange={(e) => setFee({ ...fee, amount: e.target.value })} pattern="\d+\.\d{2}" required /></label>
            <label className="field">Currency<input value={fee.currency} onChange={(e) => setFee({ ...fee, currency: e.target.value.toUpperCase() })} maxLength={3} required /></label>
          </div>
          <table className="admin-table">
            <thead><tr><th>Provider</th><th>Enabled</th><th>Mode</th></tr></thead>
            <tbody>{providers.map((p, i) => (
              <tr key={p.provider}>
                <td>{p.provider}</td>
                <td><input type="checkbox" checked={p.enabled} onChange={(e) => setProviders(providers.map((x, j) => j === i ? { ...x, enabled: e.target.checked } : x))} /></td>
                <td><input value={p.mode} onChange={(e) => setProviders(providers.map((x, j) => j === i ? { ...x, mode: e.target.value } : x))} /></td>
              </tr>
            ))}</tbody>
          </table>
          {message && <div className="info-message" role="status">{message}</div>}
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="button">Save payment config</button>
        </form>
      </section>
      {role === 'admin' && <MessagingSection />}
    </div>
  )
}

function MessagingSection() {
  const [entries, setEntries] = useState<MessagingEntry[]>([])
  const [error, setError] = useState('')
  async function load() { try { setEntries((await api<{ entries: MessagingEntry[] }>('/api/admin/config/messaging')).entries) } catch (c) { setError(c instanceof Error ? c.message : 'Unable to load contacts.') } }
  useEffect(() => { void load() }, [])
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('')
    const v = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    try { await api('/api/admin/config/messaging', jsonRequest({ channel: v.channel, purpose: v.purpose, value: v.value })); event.currentTarget.reset(); await load() }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to add contact.') }
  }
  async function remove(id: string) {
    if (!window.confirm('Remove this contact?')) return
    try { await api(`/api/admin/config/messaging/${id}`, request('DELETE')); await load() } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to remove.') }
  }
  return (
    <section className="admin-detail">
      <h2>WhatsApp &amp; email contacts</h2>
      <p className="admin-detail-ref">Numbers and senders used for candidate contact and support (database-driven).</p>
      {error && <div className="form-error" role="alert">{error}</div>}
      <table className="admin-table">
        <thead><tr><th>Channel</th><th>Purpose</th><th>Value</th><th /></tr></thead>
        <tbody>
          {entries.map((e) => <tr key={e.id}><td>{e.channel}</td><td>{e.purpose}</td><td>{e.value}</td><td><button className="text-link" onClick={() => void remove(e.id)}>Remove</button></td></tr>)}
          {!entries.length && <tr><td colSpan={4} className="admin-empty">No contacts configured.</td></tr>}
        </tbody>
      </table>
      <form className="compact-form" onSubmit={add}>
        <label className="field">Channel<select name="channel"><option value="whatsapp">WhatsApp</option><option value="email">Email</option></select></label>
        <label className="field">Purpose<input name="purpose" placeholder="support" maxLength={60} required /></label>
        <label className="field">Value<input name="value" placeholder="+971 50 000 0000 or help@portal" maxLength={254} required /></label>
        <button className="button">Add contact</button>
      </form>
    </section>
  )
}

function AnnouncementsTab() {
  const [list, setList] = useState<AdminAnnouncement[]>([])
  const [editing, setEditing] = useState<AdminAnnouncement | null>(null)
  const [error, setError] = useState('')
  async function load() { try { setList((await api<{ announcements: AdminAnnouncement[] }>('/api/admin/announcements')).announcements) } catch (c) { setError(c instanceof Error ? c.message : 'Unable to load announcements.') } }
  useEffect(() => { void load() }, [])
  const toInput = (iso: string | null) => (iso ? iso.slice(0, 16) : '')
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('')
    const v = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    const body = {
      title: v.title, body: v.body, linkUrl: v.linkUrl || '', enabled: v.enabled === 'on',
      startsAt: v.startsAt ? new Date(v.startsAt).toISOString() : '', endsAt: v.endsAt ? new Date(v.endsAt).toISOString() : '',
    }
    try {
      if (editing) await api(`/api/admin/announcements/${editing.id}`, request('PATCH', body))
      else await api('/api/admin/announcements', jsonRequest(body))
      setEditing(null); event.currentTarget.reset(); await load()
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to save announcement.') }
  }
  async function remove(id: string) {
    if (!window.confirm('Delete this announcement?')) return
    try { await api(`/api/admin/announcements/${id}`, request('DELETE')); await load() } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to delete.') }
  }
  return (
    <div className="admin-grid">
      <section>
        {error && <div className="form-error" role="alert">{error}</div>}
        <table className="admin-table">
          <thead><tr><th>Title</th><th>Enabled</th><th>Window</th><th /></tr></thead>
          <tbody>
            {list.map((a) => (
              <tr key={a.id}>
                <td>{a.title}</td><td>{a.enabled ? 'Yes' : 'No'}</td>
                <td>{a.startsAt ? new Date(a.startsAt).toLocaleDateString() : '—'} → {a.endsAt ? new Date(a.endsAt).toLocaleDateString() : '—'}</td>
                <td><button className="text-link" onClick={() => setEditing(a)}>Edit</button> <button className="text-link" onClick={() => void remove(a.id)}>Delete</button></td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={4} className="admin-empty">No announcements yet.</td></tr>}
          </tbody>
        </table>
      </section>
      <aside className="admin-detail">
        <h2>{editing ? 'Edit announcement' : 'New announcement'}</h2>
        <form className="compact-form" onSubmit={save} key={editing?.id ?? 'new'}>
          <label className="field">Title<input name="title" defaultValue={editing?.title} maxLength={160} required /></label>
          <label className="field">Body<textarea name="body" defaultValue={editing?.body} rows={3} maxLength={1000} required /></label>
          <label className="field">Link URL (optional)<input name="linkUrl" type="url" defaultValue={editing?.linkUrl ?? ''} maxLength={500} /></label>
          <label className="field">Starts (optional)<input name="startsAt" type="datetime-local" defaultValue={toInput(editing?.startsAt ?? null)} /></label>
          <label className="field">Ends (optional)<input name="endsAt" type="datetime-local" defaultValue={toInput(editing?.endsAt ?? null)} /></label>
          <label className="admin-checkbox"><input name="enabled" type="checkbox" defaultChecked={editing?.enabled ?? false} /> Enabled (visible to visitors)</label>
          <div className="admin-actions">
            <button className="button">{editing ? 'Save changes' : 'Create announcement'}</button>
            {editing && <button type="button" className="button button--ghost" onClick={() => setEditing(null)}>Cancel</button>}
          </div>
        </form>
      </aside>
    </div>
  )
}
