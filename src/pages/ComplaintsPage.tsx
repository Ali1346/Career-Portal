import { useEffect, useState, type FormEvent } from 'react'
import {
  Check, Clipboard, FileCheck2, LockKeyhole, Mail, MessageCircle,
  Send, ShieldCheck,
} from 'lucide-react'
import { api, jsonRequest } from '../lib/api'

type ComplaintStatus = {
  reference: string
  category: string
  status: string
  adminResponse: string | null
  submittedAt: string
  updatedAt: string
}

function humanize(value: string) {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export function ComplaintsPage() {
  const [reference, setReference] = useState('')
  const [tracked, setTracked] = useState<ComplaintStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [trackError, setTrackError] = useState('')
  const [copied, setCopied] = useState(false)
  const [support, setSupport] = useState<{ email: string; whatsapp: string }>({ email: '', whatsapp: '' })

  useEffect(() => {
    void api<{ email: string; whatsapp: string }>('/api/support-contact').then(setSupport).catch(() => undefined)
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('')
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>
    try {
      const result = await api<{ reference: string }>('/api/complaints', jsonRequest({
        name: values.name,
        email: values.email,
        whatsapp: values.whatsapp,
        applicationReference: values.applicationReference.trim().toUpperCase(),
        category: values.category,
        preferredReply: values.preferredReply,
        message: values.message,
        consentAccepted: values.consentAccepted === 'on',
      }))
      setReference(result.reference)
      form.reset()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to submit complaint.')
    } finally { setBusy(false) }
  }

  async function track(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setTrackError(''); setTracked(null)
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    try {
      const result = await api<{ complaint: ComplaintStatus }>('/api/complaint-status', jsonRequest({
        reference: values.reference.trim().toUpperCase(),
        email: values.email,
      }))
      setTracked(result.complaint)
    } catch (caught) {
      setTrackError(caught instanceof Error ? caught.message : 'No matching complaint found.')
    } finally { setBusy(false) }
  }

  async function copyReference() {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(reference)
    } else {
      const input = document.createElement('textarea')
      input.value = reference
      input.style.position = 'fixed'
      input.style.opacity = '0'
      document.body.appendChild(input)
      input.select()
      document.execCommand('copy')
      input.remove()
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <section className="complaints-page">
      <div className="container complaints-layout">
        <div className="complaints-main">
          <header className="complaints-heading">
            <h1>Tell us what went wrong.</h1>
            <p>Report an application, payment, test, account, invigilator, or website issue. Your complaint is recorded privately and sent to the support team.</p>
          </header>

          <form className="complaint-form" onSubmit={submit}>
            <div className="field-grid">
              <label className="field">Your name<input name="name" autoComplete="name" maxLength={120} required /></label>
              <label className="field">Email address<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
              <label className="field">WhatsApp number (optional)<input name="whatsapp" type="tel" autoComplete="tel" maxLength={24} /></label>
              <label className="field">Application reference (optional)<input name="applicationReference" pattern="APP-[0-9]{4}-[A-Za-z2-9]{10}" placeholder="APP-2026-XXXXXXXXXX" /></label>
              <label className="field">Issue category<select name="category" defaultValue="" required>
                <option value="" disabled>Select an issue category</option>
                <option value="application">Application</option><option value="payment">Payment</option>
                <option value="online_test">Online test</option><option value="account_access">Account access</option>
                <option value="invigilator_referral">Invigilator referral</option><option value="website_problem">Website problem</option>
                <option value="other">Other</option>
              </select></label>
              <fieldset className="reply-channel">
                <legend>Preferred reply channel</legend>
                <label><input type="radio" name="preferredReply" value="email" defaultChecked /> Email</label>
                <label><input type="radio" name="preferredReply" value="whatsapp" /> WhatsApp</label>
                <label><input type="radio" name="preferredReply" value="either" /> Either</label>
              </fieldset>
              <label className="field field--full">What happened?<textarea name="message" rows={7} minLength={20} maxLength={4000} placeholder="Describe the issue, when it happened, and any steps you already tried." required /></label>
            </div>
            <label className="complaint-consent"><input name="consentAccepted" type="checkbox" required /> I confirm this report is accurate and may be used to investigate my complaint.</label>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="button" disabled={busy}><Send /> {busy ? 'Submitting...' : 'Submit complaint securely'}</button>
          </form>

          {reference && (
            <div className="complaint-success" role="status">
              <span><Check /></span>
              <div><h2>Complaint received</h2><p>Your complaint is recorded privately and support notification has been triggered.</p></div>
              <div className="complaint-reference"><small>Your private reference</small><strong>{reference}</strong></div>
              <button type="button" aria-label="Copy complaint reference" onClick={() => void copyReference()}><Clipboard />{copied ? 'Copied' : 'Copy'}</button>
            </div>
          )}

          <details className="complaint-tracker">
            <summary>Already submitted? Track a complaint</summary>
            <form className="compact-form" onSubmit={track}>
              <div className="field-grid">
                <label className="field">Complaint reference<input name="reference" pattern="CMP-[0-9]{4}-[A-Za-z2-9]{10}" placeholder="CMP-2026-XXXXXXXXXX" required /></label>
                <label className="field">Email address<input name="email" type="email" required /></label>
              </div>
              {trackError && <div className="form-error" role="alert">{trackError}</div>}
              <button className="button button--small" disabled={busy}>Check complaint</button>
            </form>
            {tracked && <div className="tracked-complaint">
              <span className={`pill pill--${tracked.status}`}>{humanize(tracked.status)}</span>
              <h3>{tracked.reference}</h3>
              <dl>
                <div><dt>Category</dt><dd>{humanize(tracked.category)}</dd></div>
                <div><dt>Submitted</dt><dd>{new Date(tracked.submittedAt).toLocaleString()}</dd></div>
                <div><dt>Last updated</dt><dd>{new Date(tracked.updatedAt).toLocaleString()}</dd></div>
              </dl>
              {tracked.adminResponse && <div className="support-response"><strong>Support response</strong><p>{tracked.adminResponse}</p></div>}
            </div>}
          </details>
        </div>

        <aside className="complaints-process">
          <h2>What happens next</h2>
          <ol>
            <li><span><FileCheck2 /></span><div><strong>1. Reference issued</strong><p>We securely record your complaint and issue a private reference.</p></div></li>
            <li><span><Send /></span><div><strong>2. Support notified</strong><p>Configured email and WhatsApp channels are triggered for review.</p></div></li>
            <li><span><MessageCircle /></span><div><strong>3. Response tracked</strong><p>Use your reference and email to check status and support replies.</p></div></li>
          </ol>
          <div className="urgent-support">
            <ShieldCheck />
            <div><h3>Urgent safety concern?</h3><p>If you need immediate assistance, contact support directly.</p>
              {support.email && <a href={`mailto:${support.email}`}><Mail /> {support.email}</a>}
              {support.whatsapp && <a href={`https://wa.me/${support.whatsapp.replace(/[^0-9]/g, '')}`} target="_blank" rel="noreferrer"><MessageCircle /> {support.whatsapp}</a>}
            </div>
          </div>
        </aside>
      </div>

      <section className="complaints-privacy">
        <div className="container"><LockKeyhole /><div><h2>Your report stays private.</h2><p>Complaint details are available only to authorized support staff and the person who holds the matching reference and email.</p></div></div>
      </section>
    </section>
  )
}
