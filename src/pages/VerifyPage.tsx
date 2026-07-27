import { useEffect, useState } from 'react'
import { CheckCircle2, ShieldAlert } from 'lucide-react'
import { api, jsonRequest } from '../lib/api'

export function VerifyPage({ token }: { token: string }) {
  const [state, setState] = useState<'working' | 'ok' | 'fail'>('working')
  const [message, setMessage] = useState('Verifying your email…')

  useEffect(() => {
    void api('/api/auth/candidate/verify', jsonRequest({ token }))
      .then(() => { setState('ok'); setMessage('Your email is verified. You can now sign in and apply.') })
      .catch((error: Error) => { setState('fail'); setMessage(error.message) })
  }, [token])

  return (
    <section className="utility-page"><div className="container narrow-shell success-panel">
      {state === 'ok' ? <CheckCircle2 size={52} /> : state === 'fail' ? <ShieldAlert size={52} /> : null}
      <h1>{state === 'working' ? 'Verifying…' : state === 'ok' ? 'Email verified' : 'Verification failed'}</h1>
      <p>{message}</p>
      {state !== 'working' && <a className="button" href="/login">Continue to sign in</a>}
    </div></section>
  )
}
