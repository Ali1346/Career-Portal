import { useEffect, useState, type FormEvent } from 'react'
import {
  BadgeDollarSign, CheckCircle2, CircleAlert, Clock3, CreditCard,
  LogOut, PlusCircle, ShieldCheck, UserPlus,
} from 'lucide-react'
import { api, jsonRequest } from '../lib/api'

type ReferralStatus = 'claimed' | 'verified' | 'fake' | 'duplicate'

type InvigilatorProfile = {
  invigilator: {
    reference: string
    fullName: string
    email: string
    phone: string
    country: string
    city: string
    qualification: string
    availability: string
    status: string
    payout: { method: string | null; accountHolder: string | null; accountNumberMasked: string | null }
  }
  summary: { submitted: number; verified: number; pending: number; flagged: number; amountOwedUsd: string }
  referrals: Array<{
    applicationReference: string
    applicantName: string | null
    applicationStatus: string | null
    status: ReferralStatus
    claimedAt: string
  }>
}

function humanize(value: string) {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export function InvigilatorPage() {
  const [profile, setProfile] = useState<InvigilatorProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login')

  async function loadProfile() {
    try { setProfile(await api<InvigilatorProfile>('/api/auth/invigilator/me')) }
    catch { setProfile(null) }
    finally { setLoading(false) }
  }

  useEffect(() => { void loadProfile() }, [])

  if (loading) return <section className="utility-page"><div className="container narrow-shell"><p>Loading invigilator portal…</p></div></section>
  if (profile) return <InvigilatorDashboard profile={profile} reload={loadProfile} onSignedOut={() => setProfile(null)} />

  return (
    <section className="form-page invigilator-page" id="invigilators">
      <div className="container invigilator-auth-shell">
        <aside className="invigilator-auth-intro">
          <span className="page-kicker">Invigilator network</span>
          <h1>Your referrals, verified in one secure profile.</h1>
          <p>Create your account once, add every candidate’s application number to your list, and follow verification and reward status from your dashboard.</p>
          <ul className="feature-checklist">
            <li><ShieldCheck /><span><strong>Database verification</strong>Numbers are checked against real Career Portal applications.</span></li>
            <li><UserPlus /><span><strong>Your own referral list</strong>Keep a clear record of everyone you have helped apply.</span></li>
            <li><BadgeDollarSign /><span><strong>$1 verified reward</strong>Rewards apply only to genuine matched applications.</span></li>
          </ul>
        </aside>
        <div className="invigilator-auth-card">
          <div className="auth-tabs" role="tablist" aria-label="Invigilator account">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>Sign in</button>
            <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}>Create profile</button>
          </div>
          {mode === 'login'
            ? <InvigilatorLogin onSuccess={loadProfile} onRegister={() => setMode('register')} onForgot={() => setMode('forgot')} />
            : mode === 'forgot'
            ? <InvigilatorForgotPassword onBack={() => setMode('login')} />
            : <InvigilatorRegistration onSuccess={loadProfile} />}
        </div>
      </div>
    </section>
  )
}

function InvigilatorLogin({ onSuccess, onRegister, onForgot }: { onSuccess: () => Promise<void>; onRegister: () => void; onForgot: () => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget))
    try {
      await api('/api/auth/invigilator/login', jsonRequest(values))
      await onSuccess()
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to sign in.') }
    finally { setBusy(false) }
  }

  return (
    <form className="invigilator-account-form" onSubmit={submit}>
      <div><span className="page-kicker">Welcome back</span><h2>Sign in to your profile</h2><p>View your list, add application numbers, and check verified rewards.</p></div>
      <label className="field">Registered email<input name="email" type="email" autoComplete="email" required /></label>
      <label className="field">Password<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <div className="form-error" role="alert">{error}</div>}
      <button className="button button--wide" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      <button type="button" className="text-link" onClick={onForgot}>Forgot your password?</button>
      <p className="auth-helper">First time here? <button type="button" className="text-link" onClick={onRegister}>Create your invigilator profile</button></p>
    </form>
  )
}

function InvigilatorForgotPassword({ onBack }: { onBack: () => void }) {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true)
    const email = String(new FormData(event.currentTarget).get('email') || '')
    try {
      await api('/api/auth/invigilator/password-reset/request', jsonRequest({ email }))
      setNotice('If that account exists, a secure reset link is on its way.')
    } finally { setBusy(false) }
  }
  return <form className="invigilator-account-form" onSubmit={submit}>
    <div><span className="page-kicker">Account recovery</span><h2>Reset your password</h2><p>We will email a secure one-hour reset link.</p></div>
    <label className="field">Registered email<input name="email" type="email" autoComplete="email" required /></label>
    {notice && <div className="info-message" role="status">{notice}</div>}
    <button className="button button--wide" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
    <button type="button" className="text-link" onClick={onBack}>Back to sign in</button>
  </form>
}

function InvigilatorRegistration({ onSuccess }: { onSuccess: () => Promise<void> }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, FormDataEntryValue>
    values.consentAccepted = (values.consentAccepted === 'on') as never
    try {
      await api('/api/invigilators', jsonRequest(values))
      await onSuccess()
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to register.') }
    finally { setBusy(false) }
  }

  return (
    <form className="invigilator-account-form invigilator-registration" onSubmit={submit}>
      <div><span className="page-kicker">New account</span><h2>Create your profile</h2><p>Register identity first. Payout details stay private and are added after sign-in.</p></div>
      <div className="field-grid">
        <label className="field">Full name<input name="fullName" required maxLength={120} /></label>
        <label className="field">Email<input name="email" type="email" autoComplete="email" required /></label>
        <label className="field">Phone<input name="phone" type="tel" required /></label>
        <label className="field">Country code<input name="country" placeholder="PK" pattern="[A-Z]{2}" required /></label>
        <label className="field">City<input name="city" required maxLength={120} /></label>
        <label className="field">Highest qualification<input name="qualification" required maxLength={120} /></label>
        <label className="field field--full">Relevant experience<textarea name="experience" rows={3} minLength={10} maxLength={800} required /></label>
        <label className="field field--full">Availability and preferred locations<input name="availability" maxLength={160} required /></label>
        <label className="field field--full">Create password<input name="password" type="password" autoComplete="new-password" minLength={12} required /><small>Use at least 12 characters.</small></label>
      </div>
      <label className="consent-line"><input name="consentAccepted" type="checkbox" required /> I consent to verification, profile registration, and payout processing.</label>
      {error && <div className="form-error" role="alert">{error}</div>}
      <button className="button button--wide" disabled={busy}>{busy ? 'Creating profile…' : 'Create invigilator profile'}</button>
    </form>
  )
}

function InvigilatorDashboard({ profile, reload, onSignedOut }: { profile: InvigilatorProfile; reload: () => Promise<void>; onSignedOut: () => void }) {
  const { invigilator, summary, referrals } = profile
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [payoutMessage, setPayoutMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function addReferrals(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    const form = event.currentTarget
    const data = new FormData(form)
    const applicationReferences = String(data.get('applicationReferences') || '')
      .split(/[\s,]+/).map((item) => item.trim().toUpperCase()).filter(Boolean)
    try {
      const result = await api<{ accepted: number; alreadyYours: number; takenByOther: number }>('/api/invigilator/referrals', jsonRequest({ applicationReferences }))
      const parts = [`${result.accepted} new application number${result.accepted === 1 ? '' : 's'} added`]
      if (result.alreadyYours) parts.push(`${result.alreadyYours} already on your own list`)
      if (result.takenByOther) parts.push(`${result.takenByOther} already attached to another invigilator and cannot be moved`)
      setMessage(`${parts.join('; ')}.`)
      form.reset()
      await reload()
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to add application numbers.') }
    finally { setBusy(false) }
  }

  async function signOut() {
    try { await api('/api/auth/invigilator/logout', jsonRequest({})) }
    finally { onSignedOut() }
  }

  async function savePayout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setPayoutMessage('')
    const values = Object.fromEntries(new FormData(event.currentTarget))
    try {
      await api('/api/auth/invigilator/payout', jsonRequest(values))
      setPayoutMessage('Private payout details saved.')
      await reload()
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to save payout details.') }
    finally { setBusy(false) }
  }

  return (
    <section className="invigilator-workspace">
      <div className="invigilator-dashboard-hero">
        <div className="container invigilator-dashboard-heading">
          <div><span className="page-kicker">Invigilator profile</span><h1>Welcome, {invigilator.fullName}.</h1><p>Keep every candidate application number in your verified referral list.</p></div>
          <div className="invigilator-profile-actions"><span><small>Your reference</small><strong>{invigilator.reference}</strong></span><button className="button button--ghost" type="button" onClick={() => void signOut()}><LogOut size={17} /> Sign out</button></div>
        </div>
      </div>

      <div className="container invigilator-dashboard-grid">
        <aside className="invigilator-summary-rail">
          <div className="profile-monogram" aria-hidden="true">{invigilator.fullName.charAt(0).toUpperCase()}</div>
          <h2>{invigilator.fullName}</h2><p>{invigilator.qualification}</p>
          <dl><div><dt>Status</dt><dd>{humanize(invigilator.status)}</dd></div><div><dt>Location</dt><dd>{invigilator.city}, {invigilator.country}</dd></div><div><dt>Availability</dt><dd>{invigilator.availability}</dd></div></dl>
          <div className="payout-card"><CreditCard /><div><small>Payout method</small><strong>{invigilator.payout.method ? humanize(invigilator.payout.method) : 'Not set'}</strong><span>{invigilator.payout.accountNumberMasked}</span></div></div>
          <details className="payout-details">
            <summary>{invigilator.payout.method ? 'Update private payout details' : 'Add private payout details'}</summary>
            <form onSubmit={savePayout}>
              <label className="field">Method<select name="paymentMethod" required defaultValue={invigilator.payout.method ?? ''}><option value="" disabled>Select</option><option value="bank">Bank account</option><option value="payoneer">Payoneer</option><option value="wise">Wise</option><option value="other">Other</option></select></label>
              <label className="field">Account holder<input name="accountHolder" defaultValue={invigilator.payout.accountHolder ?? ''} required maxLength={120} /></label>
              <label className="field">Account / IBAN<input name="accountNumber" required minLength={4} maxLength={64} /></label>
              {payoutMessage && <div className="form-success" role="status">{payoutMessage}</div>}
              <button className="button button--small" disabled={busy}>Save securely</button>
            </form>
          </details>
          <p className="reward-note"><ShieldCheck /> Only matched, verified applications earn the $1 reward.</p>
        </aside>

        <main className="invigilator-dashboard-main">
          <div className="invigilator-metrics">
            <article><PlusCircle /><span>Submitted</span><strong>{summary.submitted}</strong></article>
            <article><CheckCircle2 /><span>Verified</span><strong>{summary.verified}</strong></article>
            <article><Clock3 /><span>Pending</span><strong>{summary.pending}</strong></article>
            <article><CircleAlert /><span>Flagged</span><strong>{summary.flagged}</strong></article>
            <article className="reward-metric"><BadgeDollarSign /><span>Amount owed</span><strong>${summary.amountOwedUsd}</strong></article>
          </div>

          <form className="referral-add-card" onSubmit={addReferrals}>
            <div><span className="page-kicker">Add to your list</span><h2>Submit candidate application numbers</h2><p>Paste one or several real APP- numbers. You can separate them with a new line, space, or comma.</p></div>
            <label className="field">Application numbers<textarea name="applicationReferences" rows={4} required placeholder={'APP-2026-XXXXXXXXXX\nAPP-2026-YYYYYYYYYY'} /></label>
            {error && <div className="form-error" role="alert">{error}</div>}
            {message && <div className="form-success" role="status">{message}</div>}
            <button className="button" disabled={busy}>{busy ? 'Adding…' : 'Add application numbers'}</button>
          </form>

          <section className="referral-list-card">
            <div className="referral-list-heading"><div><span className="page-kicker">Your record</span><h2>Candidate application list</h2></div><span>{referrals.length} total</span></div>
            <div className="referral-table-wrap">
              <table className="referral-table">
                <thead><tr><th>Application number</th><th>Candidate</th><th>Application status</th><th>Verification</th><th>Added</th></tr></thead>
                <tbody>
                  {referrals.map((referral) => <tr key={referral.applicationReference}><td><strong>{referral.applicationReference}</strong></td><td>{referral.applicantName ?? 'Awaiting a verified match'}</td><td>{referral.applicationStatus ? humanize(referral.applicationStatus) : '—'}</td><td><span className={`pill pill--${referral.status}`}>{humanize(referral.status)}</span></td><td>{new Date(referral.claimedAt).toLocaleDateString()}</td></tr>)}
                  {!referrals.length && <tr><td colSpan={5} className="admin-empty">No application numbers yet. Add the first candidate above.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </main>
      </div>
    </section>
  )
}
