import { useState, type FormEvent } from 'react'
import { KeyRound } from 'lucide-react'
import { api, jsonRequest } from '../lib/api'

export function ResetPasswordPage({ token, accountType }: { token: string; accountType: 'candidate' | 'invigilator' }) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    if (values.password !== values.confirmPassword) {
      setError('Passwords do not match.')
      setBusy(false)
      return
    }
    try {
      await api(`/api/auth/${accountType}/password-reset/confirm`, jsonRequest({ token, password: values.password }))
      setDone(true)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to reset password.')
    } finally { setBusy(false) }
  }

  return (
    <section className="utility-page"><div className="container narrow-shell">
      <KeyRound size={46} />
      <h1>{done ? 'Password reset' : 'Reset your password'}</h1>
      {done ? (
        <>
          <p>Your password has been changed. Sign in with the new password to continue.</p>
          <a className="button" href={accountType === 'candidate' ? '/login' : '/invigilators'}>Continue to sign in</a>
        </>
      ) : (
        <>
          <p>Choose a new password for your Career Portal account.</p>
          <form className="compact-form" onSubmit={submit}>
            <label className="field">New password<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={256} required /></label>
            <label className="field">Confirm new password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={256} required /></label>
            <p className="fieldset-note">Use at least 12 characters.</p>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="button" disabled={busy}>{busy ? 'Resetting...' : 'Reset password'}</button>
          </form>
        </>
      )}
    </div></section>
  )
}
