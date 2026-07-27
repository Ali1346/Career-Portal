import { useState, type FormEvent } from 'react'
import { LogIn, UserPlus } from 'lucide-react'
import { api, jsonRequest } from '../lib/api'
import { navigate } from '../lib/navigation'

export function AuthPage({ onAuthed, reason }: { onAuthed: (email: string) => void; reason?: string }) {
  const [mode, setMode] = useState<'login' | 'register' | 'verify' | 'forgot'>('login')
  const [verificationEmail, setVerificationEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    try {
      if (mode === 'verify') {
        await api('/api/auth/candidate/verify-code', jsonRequest({ email: verificationEmail, code: values.code }))
        setNotice('Email verified. Sign in to continue.')
        setMode('login')
      } else if (mode === 'forgot') {
        await api('/api/auth/candidate/password-reset/request', jsonRequest({ email: values.email }))
        setNotice('If that account exists and is verified, a password reset link is on its way.')
      } else if (mode === 'register') {
        await api('/api/auth/candidate/register', jsonRequest({
          fullName: values.fullName, email: values.email, phone: values.phone,
          city: values.city, country: values.country.toUpperCase(), whatsapp: values.whatsapp,
          password: values.password,
          ...(values.referredBy?.trim() ? { referredBy: values.referredBy.trim().toUpperCase() } : {}),
        }))
        setVerificationEmail(values.email)
        setNotice('A six-digit verification code was sent to your email.')
        setMode('verify')
      } else {
        const result = await api<{ email: string }>('/api/auth/candidate/login', jsonRequest({ email: values.email, password: values.password }))
        onAuthed(result.email)
        navigate('/apply')
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Something went wrong. Please try again.')
    } finally { setBusy(false) }
  }

  const title = mode === 'forgot' ? 'Reset your password' : mode === 'verify' ? 'Verify your email' : mode === 'login' ? 'Sign in to your account' : 'Create your account'

  return (
    <section className="utility-page"><div className="container narrow-shell">
      {mode === 'login' ? <LogIn size={46} /> : <UserPlus size={46} />}
      <h1>{title}</h1>
      <p>{mode === 'forgot'
        ? 'Enter your email address and we will send a secure reset link if the account is verified.'
        : mode === 'verify'
        ? `Enter the six-digit code sent to ${verificationEmail}.`
        : reason === 'apply'
        ? 'Applications are tied to a verified account so you can track and manage them securely.'
        : reason === 'test'
        ? 'Sign in or register so your verified online-test result can be saved privately.'
        : reason === 'dashboard'
        ? 'Sign in to view your applications and online-test results in one place.'
        : 'Register with your email, verify it, then sign in to apply and track your applications.'}</p>
      <form className="compact-form" onSubmit={submit}>
        {mode === 'register' && <>
          <label className="field">Full name<input name="fullName" autoComplete="name" maxLength={120} required /></label>
          <div className="field-grid">
            <label className="field">Phone<input name="phone" type="tel" autoComplete="tel" required /></label>
            <label className="field">WhatsApp number<input name="whatsapp" type="tel" required /></label>
            <label className="field">City<input name="city" autoComplete="address-level2" maxLength={120} required /></label>
            <label className="field">Country code<input name="country" placeholder="PK" pattern="[A-Za-z]{2}" maxLength={2} required /></label>
          </div>
          <label className="field">Invigilator ID (optional)<input name="referredBy" autoComplete="off" pattern="INV-\d{4}-[A-Za-z2-9]{10}" placeholder="INV-2026-XXXXXXXXXX" /><small>If an invigilator referred you, enter their ID. Optional — you can register without it.</small></label>
        </>}
        {mode !== 'verify' && <label className="field">Email address<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>}
        {mode === 'verify' && <label className="field">Verification code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>}
        {mode !== 'forgot' && mode !== 'verify' && <label className="field">Password
          <input name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'register' ? 12 : undefined} maxLength={256} required />
        </label>}
        {mode === 'register' && <p className="fieldset-note">Use at least 12 characters.</p>}
        {notice && <div className="info-message" role="status">{notice}</div>}
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="button" disabled={busy}>{busy ? 'Please wait...' : mode === 'forgot' ? 'Send reset link' : mode === 'verify' ? 'Verify email' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
      </form>
      <button className="text-link" type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); setNotice('') }}>
        {mode === 'login' ? 'Need an account? Register' : 'Back to sign in'}
      </button>
      {mode === 'login' && <button className="text-link" type="button" onClick={() => { setMode('forgot'); setError(''); setNotice('') }}>
        Forgot your password?
      </button>}
    </div></section>
  )
}
