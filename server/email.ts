import sgMail from '@sendgrid/mail'
import pino from 'pino'
import { config, emailConfigured } from './config.ts'

const logger = pino({ level: config.LOG_LEVEL })

if (emailConfigured) sgMail.setApiKey(config.SENDGRID_API_KEY!)

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] as string
  ))
}

export async function sendVerificationEmail(to: string, link: string, code: string) {
  const subject = 'Verify your Career Portal email'
  const text = `Confirm your email to activate your Career Portal account.\n\nVerification code: ${code}\n\nOr open this link in the same browser you used to register:\n${link}\n\nThe code and link expire in 24 hours. If you did not request this, ignore this message.`
  const safeLink = escapeHtml(link)
  const html = `<p>Confirm your email to activate your Career Portal account.</p>
    <p>Your six-digit verification code is:</p>
    <p style="font-size:28px;font-weight:700;letter-spacing:6px">${escapeHtml(code)}</p>
    <p>Open this link <strong>in the same browser you used to register</strong>:</p>
    <p><a href="${safeLink}">${safeLink}</a></p>
    <p>The link expires in 24 hours. If you did not request this, ignore this message.</p>`

  if (!emailConfigured) {
    // Dev fallback: no SendGrid key configured. Log the link so local flows can be completed.
    logger.warn({ to, link, code }, 'Email not configured; logging verification code and link instead of sending')
    return
  }
  await sgMail.send({ to, from: config.EMAIL_FROM, subject, text, html })
}

export async function sendPasswordResetEmail(to: string, link: string) {
  const subject = 'Reset your Career Portal password'
  const text = `Use this link to reset your Career Portal password:\n${link}\n\nThe link expires in 1 hour. If you did not request this, ignore this message.`
  const safeLink = escapeHtml(link)
  const html = `<p>Use this link to reset your Career Portal password:</p>
    <p><a href="${safeLink}">${safeLink}</a></p>
    <p>The link expires in 1 hour. If you did not request this, ignore this message.</p>`

  if (!emailConfigured) {
    logger.warn({ to, link }, 'Email not configured; logging password reset link instead of sending')
    return
  }
  await sgMail.send({ to, from: config.EMAIL_FROM, subject, text, html })
}

// Generic transactional email. `from` may be an admin-configured sender identity (DB-driven).
export async function sendNotificationEmail(to: string, subject: string, text: string, from?: string) {
  const html = `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`
  if (!emailConfigured) {
    logger.warn({ to, subject, text }, 'Email not configured; logging notification instead of sending')
    return
  }
  await sgMail.send({ to, from: from ?? config.EMAIL_FROM, subject, text, html })
}

export async function sendLoginAlert(to: string, detail: { ip: string | null; userAgent: string | null; whenIso: string }) {
  const subject = 'New administrator sign-in on your Career Portal account'
  const lines = [`A new administrator sign-in was detected:`, ``, `Time: ${detail.whenIso}`, `IP address: ${detail.ip ?? 'unknown'}`, `Device: ${detail.userAgent ?? 'unknown'}`, ``, `If this was not you, revoke all sessions and change your password immediately.`]
  const text = lines.join('\n')
  const html = `<p>A new administrator sign-in was detected:</p><ul><li>Time: ${escapeHtml(detail.whenIso)}</li><li>IP address: ${escapeHtml(detail.ip ?? 'unknown')}</li><li>Device: ${escapeHtml(detail.userAgent ?? 'unknown')}</li></ul><p><strong>If this was not you, revoke all sessions and change your password immediately.</strong></p>`
  if (!emailConfigured) {
    logger.warn({ to, ...detail }, 'Email not configured; logging admin login alert instead of sending')
    return
  }
  await sgMail.send({ to, from: config.EMAIL_FROM, subject, text, html })
}
