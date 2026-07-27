import pino from 'pino'
import { config } from './config.ts'
import { query, queryOne } from './db.ts'
import { sendWhatsAppText } from './whatsapp.ts'
import { sendNotificationEmail } from './email.ts'

const logger = pino({ level: config.LOG_LEVEL })

export type NotificationEvent = 'submitted' | 'accepted' | 'rejected'

type ApplicantRow = { reference: string; email: string; whatsapp_primary: string | null; job_title: string }
type ComplaintNotice = {
  id: string
  reference: string
  name: string
  email: string
  whatsapp: string | null
  applicationReference: string | null
  category: string
  preferredReply: string
  message: string
}

export function buildMessage(event: NotificationEvent, applicant: { reference: string; jobTitle: string }, reason?: string) {
  const portal = config.PORTAL_NAME
  const tail = `\n\nReference: ${applicant.reference}\n— ${portal}`
  switch (event) {
    case 'submitted':
      return { subject: `Application received — ${applicant.reference}`, text: `Your application for "${applicant.jobTitle}" has been received and your payment is confirmed. It is now in the review queue.${tail}` }
    case 'accepted':
      return { subject: `Good news about your application — ${applicant.reference}`, text: `Congratulations. Your application for "${applicant.jobTitle}" has been accepted. Our team will contact you with next steps.${tail}` }
    case 'rejected':
      return { subject: `Update on your application — ${applicant.reference}`, text: `Thank you for applying for "${applicant.jobTitle}". After review, your application was not successful.${reason ? `\n\nReason: ${reason}` : ''}${tail}` }
  }
}

// Admin-configurable email sender identity (DB-driven), falling back to the env default.
async function notificationSender() {
  const row = await queryOne(`SELECT value FROM messaging_config WHERE channel='email' AND purpose='notifications' AND active = true LIMIT 1`) as { value: string } | undefined
  return row?.value ?? config.EMAIL_FROM
}

// Fire-and-forget: notification failures must never break the triggering request.
export async function notifyApplicant(applicationId: string, event: NotificationEvent, reason?: string) {
  const applicant = await queryOne(`SELECT a.reference, a.email, a.whatsapp_primary, j.title AS job_title
    FROM applications a JOIN jobs j ON j.id = a.job_id WHERE a.id=$1`, [applicationId]) as ApplicantRow | undefined
  if (!applicant) { logger.warn({ applicationId }, 'notifyApplicant: application not found'); return }
  const { subject, text } = buildMessage(event, { reference: applicant.reference, jobTitle: applicant.job_title }, reason)
  const from = await notificationSender()
  const results = await Promise.allSettled([
    applicant.whatsapp_primary ? sendWhatsAppText(applicant.whatsapp_primary, text) : Promise.resolve(),
    sendNotificationEmail(applicant.email, subject, text, from),
  ])
  for (const result of results) if (result.status === 'rejected') logger.warn({ err: result.reason, applicationId, event }, 'notification channel failed')
  await query(`INSERT INTO audit_logs (actor_type,action,entity_type,entity_id,metadata) VALUES ('system','notification.sent','application',$1,$2)`,
    [applicationId, JSON.stringify({ event })]).catch(() => undefined)
}

async function complaintDestinations() {
  const rows = await query(`SELECT channel,value,purpose FROM messaging_config
    WHERE active=true AND purpose IN ('complaints','support')
    ORDER BY CASE purpose WHEN 'complaints' THEN 0 ELSE 1 END, updated_at DESC`) as
    Array<{ channel: string; value: string; purpose: string }>
  return {
    email: rows.find((row) => row.channel === 'email')?.value ?? config.SUPPORT_EMAIL,
    whatsapp: rows.find((row) => row.channel === 'whatsapp')?.value ?? config.SUPPORT_WHATSAPP,
  }
}

export async function notifyAdminOfComplaint(complaint: ComplaintNotice) {
  const destinations = await complaintDestinations()
  const subject = `New complaint ${complaint.reference} — ${complaint.category.replaceAll('_', ' ')}`
  const text = [
    'A new Career Portal complaint was submitted.',
    '',
    `Reference: ${complaint.reference}`,
    `Name: ${complaint.name}`,
    `Email: ${complaint.email}`,
    `WhatsApp: ${complaint.whatsapp ?? 'not supplied'}`,
    `Preferred reply: ${complaint.preferredReply}`,
    `Application: ${complaint.applicationReference ?? 'not supplied'}`,
    `Category: ${complaint.category.replaceAll('_', ' ')}`,
    '',
    complaint.message,
  ].join('\n')
  const whatsappText = text.length > 3000 ? `${text.slice(0, 2997)}...` : text
  const results = await Promise.allSettled([
    sendNotificationEmail(destinations.email, subject, text),
    sendWhatsAppText(destinations.whatsapp, whatsappText),
  ])
  for (const result of results) if (result.status === 'rejected') {
    logger.warn({ err: result.reason, complaintId: complaint.id }, 'complaint admin notification channel failed')
  }
  await query(`INSERT INTO audit_logs (actor_type,action,entity_type,entity_id,metadata)
    VALUES ('system','complaint.admin_notified','complaint',$1,$2)`,
  [complaint.id, JSON.stringify({ reference: complaint.reference })]).catch(() => undefined)
}

export async function notifyComplainantOfUpdate(complaint: Pick<ComplaintNotice, 'id' | 'reference' | 'email' | 'whatsapp'> & { status: string; adminResponse: string | null }) {
  const subject = `Complaint update — ${complaint.reference}`
  const text = [
    `Your Career Portal complaint is now ${complaint.status.replaceAll('_', ' ')}.`,
    complaint.adminResponse ? `\nSupport response:\n${complaint.adminResponse}` : '',
    `\nComplaint reference: ${complaint.reference}`,
  ].join('\n')
  const from = await notificationSender()
  const results = await Promise.allSettled([
    sendNotificationEmail(complaint.email, subject, text, from),
    complaint.whatsapp ? sendWhatsAppText(complaint.whatsapp, text) : Promise.resolve(),
  ])
  for (const result of results) if (result.status === 'rejected') {
    logger.warn({ err: result.reason, complaintId: complaint.id }, 'complaint update notification channel failed')
  }
}
