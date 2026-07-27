import { useEffect, useState } from 'react'
import { CheckCircle2, CircleDollarSign, LockKeyhole } from 'lucide-react'
import { api, jsonRequest, type Provider } from '../lib/api'
import { pathFor } from '../lib/navigation'

type Pending = { reference: string; email: string }

export function PaymentPage({ paypalOrderId, stripeSessionId }: { paypalOrderId?: string; stripeSessionId?: string }) {
  const [pending] = useState<Pending | null>(() => { try { return JSON.parse(sessionStorage.getItem('portal.pending') ?? 'null') } catch { return null } })
  const [providers, setProviders] = useState<Provider[]>([])
  const [fee, setFee] = useState({ amount: '0.00', currency: 'USD' })
  const [message, setMessage] = useState('')
  const [paid, setPaid] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loadingProviders, setLoadingProviders] = useState(true)
  const [providerError, setProviderError] = useState('')

  useEffect(() => {
    let active = true
    setLoadingProviders(true)
    setProviderError('')
    void api<{ providers: Provider[]; fee: { amount: string; currency: string } }>('/api/payment-providers')
      .then((data) => { if (active) { setProviders(data.providers); setFee(data.fee) } })
      .catch((error: Error) => { if (active) setProviderError(error.message || 'Unable to load payment providers.') })
      .finally(() => { if (active) setLoadingProviders(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!paypalOrderId) return
    setBusy(true)
    void api<{ status: string }>('/api/payments/paypal/capture', jsonRequest({ orderId: paypalOrderId }))
      .then((result) => { setPaid(result.status === 'paid'); setMessage(result.status === 'paid' ? 'Payment confirmed. Your application has moved to submitted.' : 'Payment is processing. Check your status shortly.') })
      .catch((error: Error) => setMessage(error.message)).finally(() => setBusy(false))
  }, [paypalOrderId])

  useEffect(() => {
    if (!stripeSessionId) return
    setBusy(true)
    void api<{ status: string }>('/api/payments/stripe/confirm', jsonRequest({ sessionId: stripeSessionId }))
      .then((result) => { setPaid(result.status === 'paid'); setMessage(result.status === 'paid' ? 'Payment confirmed. Your application has moved to submitted.' : 'Payment is processing. Check your status shortly.') })
      .catch((error: Error) => setMessage(error.message)).finally(() => setBusy(false))
  }, [stripeSessionId])

  async function start(provider: Provider) {
    if (!pending) { setMessage('Return to your application confirmation and continue from there.'); return }
    setBusy(true); setMessage('')
    try {
      const result = await api<{ approvalUrl: string }>('/api/payments/create', jsonRequest({ applicationReference: pending.reference, email: pending.email, provider: provider.id }))
      window.location.assign(result.approvalUrl)
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to start payment.') }
    finally { setBusy(false) }
  }

  if (paid) return <section className="utility-page"><div className="container narrow-shell success-panel"><CheckCircle2 size={52} /><h1>Payment confirmed</h1><p>Your application is now submitted for review. Provider verification, not the browser redirect, advanced your application.</p><a className="button" href={pathFor('status')}>Check application status</a></div></section>
  return (
    <section className="utility-page"><div className="container payment-shell">
      <div className="payment-heading"><CircleDollarSign size={46} /><div><h1>Complete application payment</h1><p>Payment options appear only at this secure step. The portal never asks you to type card, bank, or Binance account details into the application form.</p></div></div>
      {pending ? <div className="payment-summary"><span>Application</span><strong>{pending.reference}</strong><span>Fee</span><strong>{fee.currency} {fee.amount}</strong></div> : <div className="form-error" role="alert">No pending application was found in this browser. Return to the application confirmation page to continue.</div>}
      {providerError && <div className="form-error" role="alert">Unable to load payment providers. Confirm the API is running, then refresh this page.</div>}
      <div className="provider-list" aria-busy={loadingProviders}>
        {loadingProviders && <div className="empty-row">Loading payment providers...</div>}
        {!loadingProviders && !providerError && providers.map((provider) => <button key={provider.id} className="provider-row" disabled={busy || !pending || !provider.available} onClick={() => void start(provider)}><span><strong>{provider.label}</strong><small>{provider.available ? provider.mode === 'sandbox' ? 'Sandbox test enabled' : 'Secure merchant checkout' : 'Merchant activation required'}</small></span><span>{provider.available ? 'Continue' : 'Unavailable'}</span></button>)}
        {!loadingProviders && !providerError && !providers.length && <div className="empty-row">No payment providers are configured yet.</div>}
      </div>
      {busy && <p className="info-message">Confirming securely...</p>}{message && <div className="form-error" role="status">{message}</div>}
      <div className="payment-security"><LockKeyhole /><p>Applications advance only after server verification of provider signature, amount, currency, order reference, and unique event ID.</p></div>
    </div></section>
  )
}
