import { createHmac, timingSafeEqual } from 'node:crypto'
import { config, stripeConfigured } from './config.ts'

const baseUrl = 'https://api.stripe.com'

// Currencies whose minor unit is the whole unit (no cents).
const zeroDecimalCurrencies = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF'])

export function toMinorUnits(amount: string, currency: string) {
  if (!/^\d{1,6}\.\d{2}$/.test(amount)) throw new Error('Unsupported amount format')
  const [whole, cents] = amount.split('.')
  if (zeroDecimalCurrencies.has(currency.toUpperCase())) {
    if (cents !== '00') throw new Error(`${currency} does not support fractional amounts`)
    return Number(whole)
  }
  return Number(whole) * 100 + Number(cents)
}

export function fromMinorUnits(minor: number, currency: string) {
  if (!Number.isInteger(minor) || minor < 0) throw new Error('Unsupported amount value')
  if (zeroDecimalCurrencies.has(currency.toUpperCase())) return `${minor}.00`
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, '0')}`
}

async function stripeRequest(path: string, params?: URLSearchParams) {
  if (!stripeConfigured) throw new Error('Stripe is not configured')
  const response = await fetch(`${baseUrl}${path}`, {
    method: params ? 'POST' : 'GET',
    headers: {
      authorization: `Bearer ${config.STRIPE_SECRET_KEY}`,
      ...(params ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: params?.toString(),
  })
  const body = await response.json() as Record<string, unknown> & { error?: { message?: string } }
  if (!response.ok) throw new Error(`Stripe request failed: ${body.error?.message ?? response.status}`)
  return body
}

export type StripeSession = {
  id: string
  url: string | null
  status: string | null
  payment_status: string | null
  amount_total: number | null
  currency: string | null
  payment_intent: string | null
}

export async function createStripeCheckoutSession(reference: string, applicationId: string, amount: string, currency: string) {
  const params = new URLSearchParams({
    mode: 'payment',
    client_reference_id: applicationId,
    // Stripe substitutes the literal {CHECKOUT_SESSION_ID} placeholder on redirect.
    success_url: `${config.APP_ORIGIN}/?payment=stripe-return&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${config.APP_ORIGIN}/?payment=cancelled`,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': currency.toLowerCase(),
    'line_items[0][price_data][unit_amount]': String(toMinorUnits(amount, currency)),
    'line_items[0][price_data][product_data][name]': `Application fee for ${reference}`,
    'metadata[application_id]': applicationId,
    'metadata[reference]': reference,
    'payment_intent_data[metadata][application_id]': applicationId,
    'payment_intent_data[metadata][reference]': reference,
    // Keep abandoned sessions short-lived so a stale pending payment does not block retries for long.
    expires_at: String(Math.floor(Date.now() / 1000) + 30 * 60),
  })
  const body = await stripeRequest('/v1/checkout/sessions', params) as unknown as StripeSession
  if (!body.id || !body.url) throw new Error('Stripe session creation returned no checkout URL')
  return { sessionId: body.id, url: body.url }
}

export async function retrieveStripeSession(sessionId: string) {
  return await stripeRequest(`/v1/checkout/sessions/${encodeURIComponent(sessionId)}`) as unknown as StripeSession
}

// Signature format: "t=<unix seconds>,v1=<hex hmac>[,v1=...]"; signed payload is "<t>.<raw body>".
export function verifyStripeSignature(header: string | undefined, payload: Buffer, secret: string, toleranceSeconds = 300, nowMs = Date.now()) {
  if (!header) return false
  let timestamp = ''
  const signatures: string[] = []
  for (const part of header.split(',')) {
    const index = part.indexOf('=')
    if (index === -1) continue
    const key = part.slice(0, index).trim()
    const value = part.slice(index + 1).trim()
    if (key === 't') timestamp = value
    if (key === 'v1') signatures.push(value)
  }
  if (!/^\d+$/.test(timestamp) || !signatures.length) return false
  if (Math.abs(nowMs / 1000 - Number(timestamp)) > toleranceSeconds) return false
  const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(payload).digest()
  return signatures.some((signature) => {
    const candidate = Buffer.from(signature, 'hex')
    return candidate.length === expected.length && timingSafeEqual(candidate, expected)
  })
}

export function verifyStripeWebhook(signatureHeader: string | undefined, rawBody: Buffer | undefined) {
  if (!config.STRIPE_WEBHOOK_SECRET || !rawBody) return false
  return verifyStripeSignature(signatureHeader, rawBody, config.STRIPE_WEBHOOK_SECRET)
}
