import pino from 'pino'
import { config, whatsappConfigured } from './config.ts'

const logger = pino({ level: config.LOG_LEVEL })

// E.164 without the leading '+': strip everything non-numeric.
function normalizeNumber(raw: string) {
  return raw.replace(/[^0-9]/g, '')
}

// Sends a plain-text WhatsApp message via the Meta Cloud API.
// NOTE: business-initiated messages outside the 24-hour customer-service window require a
// pre-approved message TEMPLATE. Free-form text works within the window and in test/sandbox.
// For production notifications, register templates in Meta and switch type:'text' to type:'template'.
export async function sendWhatsAppText(to: string, body: string) {
  const number = normalizeNumber(to)
  if (!whatsappConfigured) {
    logger.warn({ to: number, body }, 'WhatsApp not configured; logging message instead of sending')
    return
  }
  if (!number) { logger.warn('Skipping WhatsApp send: empty recipient number'); return }
  const url = `https://graph.facebook.com/${config.WHATSAPP_API_VERSION}/${config.WHATSAPP_PHONE_NUMBER_ID}/messages`
  const response = await fetch(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${config.WHATSAPP_ACCESS_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: number, type: 'text', text: { preview_url: false, body } }),
  })
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    logger.error({ status: response.status, detail: detail.slice(0, 500) }, 'WhatsApp send failed')
    throw new Error(`WhatsApp send failed with ${response.status}`)
  }
}
