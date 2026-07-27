import { config, paypalConfigured } from './config.ts'

const baseUrl = config.PAYPAL_ENV === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com'
let tokenCache: { token: string; expiresAt: number } | null = null

async function accessToken() {
  if (!paypalConfigured) throw new Error('PayPal is not configured')
  if (tokenCache && tokenCache.expiresAt > Date.now() + 30_000) return tokenCache.token
  const credentials = Buffer.from(`${config.PAYPAL_CLIENT_ID}:${config.PAYPAL_CLIENT_SECRET}`).toString('base64')
  const response = await fetch(`${baseUrl}/v1/oauth2/token`, {
    method: 'POST',
    headers: { authorization: `Basic ${credentials}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  })
  if (!response.ok) throw new Error(`PayPal authentication failed with ${response.status}`)
  const body = await response.json() as { access_token: string; expires_in: number }
  tokenCache = { token: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 }
  return body.access_token
}

export async function createPayPalOrder(reference: string, applicationId: string, amount: string, currency: string) {
  const token = await accessToken()
  const response = await fetch(`${baseUrl}/v2/checkout/orders`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      'paypal-request-id': `create-${applicationId}`,
    },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [{
        reference_id: applicationId,
        custom_id: applicationId,
        invoice_id: reference,
        description: `Application fee for ${reference}`,
        amount: { currency_code: currency, value: amount },
      }],
      payment_source: { paypal: { experience_context: {
        brand_name: config.PORTAL_NAME,
        user_action: 'PAY_NOW',
        return_url: `${config.APP_ORIGIN}/?payment=paypal-return`,
        cancel_url: `${config.APP_ORIGIN}/?payment=cancelled`,
      } } },
    }),
  })
  const body = await response.json() as { id?: string; links?: Array<{ rel: string; href: string }>; message?: string }
  if (!response.ok || !body.id) throw new Error(`PayPal order creation failed: ${body.message ?? response.status}`)
  const approvalUrl = body.links?.find((link) => link.rel === 'payer-action' || link.rel === 'approve')?.href
  if (!approvalUrl) throw new Error('PayPal approval URL missing')
  return { orderId: body.id, approvalUrl }
}

export async function capturePayPalOrder(orderId: string) {
  const token = await accessToken()
  const response = await fetch(`${baseUrl}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      'paypal-request-id': `capture-${orderId}`,
    },
  })
  const body = await response.json() as Record<string, unknown>
  if (!response.ok && response.status !== 422) throw new Error(`PayPal capture failed with ${response.status}`)
  return body
}

export async function verifyPayPalWebhook(headers: Record<string, string | undefined>, event: unknown) {
  if (!config.PAYPAL_WEBHOOK_ID) return false
  const token = await accessToken()
  const response = await fetch(`${baseUrl}/v1/notifications/verify-webhook-signature`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      transmission_id: headers['paypal-transmission-id'],
      transmission_time: headers['paypal-transmission-time'],
      cert_url: headers['paypal-cert-url'],
      auth_algo: headers['paypal-auth-algo'],
      transmission_sig: headers['paypal-transmission-sig'],
      webhook_id: config.PAYPAL_WEBHOOK_ID,
      webhook_event: event,
    }),
  })
  if (!response.ok) return false
  const body = await response.json() as { verification_status?: string }
  return body.verification_status === 'SUCCESS'
}
