import express, { type NextFunction, type Request, type Response } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import pino from 'pino'
import { pinoHttp } from 'pino-http'
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { config, paypalConfigured, stripeConfigured } from './config.ts'
import { query, queryOne, transaction, initDb, pool } from './db.ts'
import { decryptSensitive, encryptSensitive, hashPassword, verifyPassword } from './crypto.ts'
import { announcementSchema, applicationFilterSchema, applicationSchema, assessmentAttemptSchema, candidateLoginSchema, candidatePasswordResetRequestSchema, candidatePasswordResetSchema, candidateRegisterSchema, candidateVerifyCodeSchema, changePasswordSchema, complaintCreateSchema, complaintStatusSchema, complaintUpdateSchema, invigilatorLoginSchema, invigilatorPayoutSchema, invigilatorReferralSchema, invigilatorSchema, jobCreateSchema, jobQuestionSchema, jobUpdateSchema, loginSchema, messagingConfigSchema, paymentCaptureSchema, paymentConfigSchema, paymentCreateSchema, rejectSchema, statusSchema, stripeConfirmSchema, totpEnableSchema, verifyEmailSchema } from './schemas.ts'
import { authAccountBackoff, authIpLimiter, clearAuthFailures, publicLimiter, recordAuthFailure, statusLimiter } from './rate-limit.ts'
import { upload, validateAndStoreUpload } from './uploads.ts'
import { storage, storageBackend } from './storage.ts'
import { sendLoginAlert, sendPasswordResetEmail, sendVerificationEmail } from './email.ts'
import { notifyAdminOfComplaint, notifyApplicant, notifyComplainantOfUpdate } from './notifications.ts'
import { generateBase32Secret, generateRecoveryCodes, normalizeRecoveryCode, totpAuthUri, verifyTotp } from './totp.ts'
import { capturePayPalOrder, createPayPalOrder, verifyPayPalWebhook } from './paypal.ts'
import { createStripeCheckoutSession, fromMinorUnits, retrieveStripeSession, verifyStripeWebhook, type StripeSession } from './stripe.ts'
import { classifyReferralClaims, resolveClaimStatuses } from './referrals.ts'
import { anonymizeCandidateName, assessmentSummary, workingProfessionals } from './public-results.ts'

const logger = pino({ level: config.LOG_LEVEL, redact: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.identityDocumentNumber'] })
const app = express()
app.disable('x-powered-by')
if (config.TRUST_PROXY) app.set('trust proxy', 1)

app.use(pinoHttp({ logger }))
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      connectSrc: ["'self'"],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
      // Only upgrade asset requests when the configured public origin actually serves HTTPS.
      upgradeInsecureRequests: config.NODE_ENV === 'production' && config.APP_ORIGIN.startsWith('https://') ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}))
app.use(cors({ origin: config.APP_ORIGIN, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], credentials: true, maxAge: 7200 }))
type RequestWithRawBody = Request & { rawBody?: Buffer }
// Keep the raw request bytes: Stripe webhook signatures are computed over the exact payload.
app.use(express.json({ limit: '64kb', verify: (request, _response, buffer) => { (request as RequestWithRawBody).rawBody = buffer } }))
app.use('/api', publicLimiter)

const asyncRoute = (handler: (req: Request, res: Response, next: NextFunction) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => void handler(req, res, next).catch(next)

function publicReference(prefix: 'APP' | 'INV' | 'CMP') {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = randomBytes(10)
  const suffix = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('')
  return `${prefix}-${new Date().getUTCFullYear()}-${suffix}`
}

function cleanup(keys: Array<string | null>) {
  return Promise.all(keys.filter((key): key is string => Boolean(key)).map((key) => storage.delete(key).catch(() => undefined)))
}

function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.cookie
  if (!header) return undefined
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index === -1) continue
    if (part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim())
  }
  return undefined
}

function timingSafeEqualHex(a: string, b: string) {
  const left = Buffer.from(a, 'hex')
  const right = Buffer.from(b, 'hex')
  return left.length === right.length && timingSafeEqual(left, right)
}

type CandidateContext = { id: string; email: string }

const requireCandidate = asyncRoute(async (request, response, next) => {
  const raw = readCookie(request, 'portal_candidate')
  if (!raw) { response.status(401).json({ error: 'Please sign in to continue.' }); return }
  const tokenHash = createHash('sha256').update(raw).digest('hex')
  const candidate = await queryOne(`SELECT c.id, c.email FROM candidate_sessions s
    JOIN candidates c ON c.id = s.candidate_id WHERE s.token_hash=$1 AND s.expires_at > now()`, [tokenHash]) as CandidateContext | undefined
  if (!candidate) { response.status(401).json({ error: 'Your session has expired. Please sign in again.' }); return }
  response.locals.candidate = candidate
  next()
})

type InvigilatorContext = { id: string; email: string; reference: string }

const requireInvigilator = asyncRoute(async (request, response, next) => {
  const raw = readCookie(request, 'portal_invigilator')
  if (!raw) { response.status(401).json({ error: 'Invigilator sign-in required.' }); return }
  const tokenHash = createHash('sha256').update(raw).digest('hex')
  const invigilator = await queryOne(`SELECT i.id,i.email,i.reference FROM invigilator_sessions s
    JOIN invigilators i ON i.id=s.invigilator_id WHERE s.token_hash=$1 AND s.expires_at > now()`, [tokenHash]) as InvigilatorContext | undefined
  if (!invigilator) { response.status(401).json({ error: 'Your invigilator session has expired. Please sign in again.' }); return }
  response.locals.invigilator = invigilator
  next()
})

async function createInvigilatorSession(response: Response, invigilatorId: string) {
  const token = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const expiresAt = new Date(Date.now() + config.INVIGILATOR_SESSION_TTL_MS).toISOString()
  await query('INSERT INTO invigilator_sessions (id,invigilator_id,token_hash,expires_at) VALUES ($1,$2,$3,$4)',
    [randomUUID(), invigilatorId, tokenHash, expiresAt])
  response.cookie('portal_invigilator', token, {
    httpOnly: true, secure: config.NODE_ENV === 'production', sameSite: 'strict',
    maxAge: config.INVIGILATOR_SESSION_TTL_MS, path: '/',
  })
}

type AdminContext = { id: string; email: string; role: string; totpEnabled: boolean }

async function loadAdminFromRequest(request: Request): Promise<AdminContext | undefined> {
  const raw = readCookie(request, 'portal_session')
  if (!raw) return undefined
  const tokenHash = createHash('sha256').update(raw).digest('hex')
  const row = await queryOne(`SELECT u.id, u.email, u.role, u.totp_enabled FROM admin_sessions s
    JOIN admin_users u ON u.id = s.user_id WHERE s.token_hash=$1 AND s.expires_at > now() AND u.active = true`, [tokenHash]) as
    { id: string; email: string; role: string; totp_enabled: boolean } | undefined
  return row ? { id: row.id, email: row.email, role: row.role, totpEnabled: row.totp_enabled } : undefined
}

// Authenticated but does NOT require 2FA enrollment — used for /me and the enrollment routes.
function requireAdminAuthed(...roles: string[]) {
  return asyncRoute(async (request, response, next) => {
    const admin = await loadAdminFromRequest(request)
    if (!admin) { response.status(401).json({ error: 'Administrator sign-in required.' }); return }
    if (roles.length && !roles.includes(admin.role)) { response.status(403).json({ error: 'You do not have permission for this action.' }); return }
    response.locals.admin = admin
    next()
  })
}

// Full access: authenticated AND 2FA enrolled. Mandatory 2FA is enforced here.
function requireAdmin(...roles: string[]) {
  return asyncRoute(async (request, response, next) => {
    const admin = await loadAdminFromRequest(request)
    if (!admin) { response.status(401).json({ error: 'Administrator sign-in required.' }); return }
    if (!admin.totpEnabled) { response.status(403).json({ error: 'Two-factor authentication setup is required.', mfaSetupRequired: true }); return }
    if (roles.length && !roles.includes(admin.role)) { response.status(403).json({ error: 'You do not have permission for this action.' }); return }
    response.locals.admin = admin
    next()
  })
}

function recordLoginEvent(userId: string | null, emailTried: string | null, ip: string | null, userAgent: string | null, outcome: string, isNewDevice: boolean) {
  return query(`INSERT INTO admin_login_events (user_id,email_tried,ip,user_agent,outcome,is_new_device) VALUES ($1,$2,$3,$4,$5,$6)`,
    [userId, emailTried, ip, userAgent, outcome, isNewDevice])
}

async function isNewDevice(userId: string, ip: string | null, userAgent: string | null) {
  // A prior successful login sharing this non-null IP or user agent means the device/location is known.
  // If both are null we treat it as new (safer: prefer alerting).
  const seen = await queryOne(`SELECT 1 FROM admin_login_events WHERE user_id=$1 AND outcome='success'
    AND (($2::text IS NOT NULL AND ip=$2::text) OR ($3::text IS NOT NULL AND user_agent=$3::text)) LIMIT 1`, [userId, ip, userAgent])
  return !seen
}

async function consumeRecoveryCode(userId: string, code: string) {
  const codeHash = createHash('sha256').update(normalizeRecoveryCode(code)).digest('hex')
  const rows = await query(`UPDATE admin_recovery_codes SET used_at=now() WHERE user_id=$1 AND code_hash=$2 AND used_at IS NULL RETURNING id`, [userId, codeHash])
  return rows.length > 0
}

function auditAdmin(actorId: string, action: string, entityType: string, entityId: string | string[], metadata: Record<string, unknown> = {}) {
  return query(`INSERT INTO audit_logs (actor_type,actor_id,action,entity_type,entity_id,metadata) VALUES ('admin',$1,$2,$3,$4,$5)`,
    [actorId, action, entityType, String(entityId), JSON.stringify(metadata)])
}

app.get('/api/health', asyncRoute(async (_request, response) => {
  await queryOne('SELECT 1 AS ok')
  response.json({ status: 'ok', database: 'ok' })
}))

async function cleanupExpiredAuthRows() {
  await query('DELETE FROM candidate_sessions WHERE expires_at <= now()')
  await query('DELETE FROM invigilator_sessions WHERE expires_at <= now()')
  await query('DELETE FROM admin_sessions WHERE expires_at <= now()')
  await query('DELETE FROM candidate_email_tokens WHERE expires_at <= now() OR consumed_at IS NOT NULL')
  await query('DELETE FROM candidate_password_reset_tokens WHERE expires_at <= now() OR consumed_at IS NOT NULL')
  await query('DELETE FROM invigilator_password_reset_tokens WHERE expires_at <= now() OR consumed_at IS NOT NULL')
}

app.get('/api/jobs', asyncRoute(async (_request, response) => {
  const jobs = await query(`SELECT id,title,department,location,employment_type AS "employmentType",description
    FROM jobs WHERE active = true ORDER BY created_at`)
  response.json({ jobs })
}))

app.get('/api/public-results', asyncRoute(async (_request, response) => {
  const [openJobs, outcomeRows, assessmentRow] = await Promise.all([
    query(`SELECT id,title,department,location,employment_type AS "employmentType",description
      FROM jobs WHERE active=true ORDER BY created_at`),
    query(`SELECT a.full_name AS "fullName",j.title AS role,j.department,j.location,a.updated_at AS "acceptedAt"
      FROM applications a JOIN jobs j ON j.id=a.job_id
      WHERE a.status='accepted' AND a.payment_status='paid' AND a.public_outcome_consent=true
      ORDER BY a.updated_at DESC LIMIT 12`) as Promise<Array<{ fullName: string; role: string; department: string; location: string; acceptedAt: Date }>>,
    queryOne(`SELECT COUNT(*)::int AS completed,
      COUNT(*) FILTER (WHERE passed=true)::int AS passed FROM assessment_attempts`) as Promise<{ completed: number; passed: number } | undefined>,
  ])
  response.json({
    openJobs,
    workingProfessionals,
    outcomes: outcomeRows.map((row) => ({
      candidate: anonymizeCandidateName(row.fullName),
      role: row.role,
      department: row.department,
      location: row.location,
      acceptedAt: row.acceptedAt,
    })),
    assessment: assessmentSummary(assessmentRow?.completed ?? 0, assessmentRow?.passed ?? 0),
  })
}))

async function jobQuestions(jobId: string) {
  const rows = await query(`SELECT id,label,field_type AS "fieldType",options,required,sort_order AS "sortOrder"
    FROM job_questions WHERE job_id=$1 ORDER BY sort_order, label`, [jobId]) as Array<{ id: string; label: string; fieldType: string; options: string | null; required: boolean; sortOrder: number }>
  return rows.map((row) => ({ id: row.id, label: row.label, fieldType: row.fieldType, required: row.required, sortOrder: row.sortOrder, options: row.options ? JSON.parse(row.options) as string[] : null }))
}

app.get('/api/jobs/:id/questions', asyncRoute(async (request, response) => {
  response.json({ questions: await jobQuestions(String(request.params.id)) })
}))

app.get('/api/assessments', requireCandidate, asyncRoute(async (_request, response) => {
  const candidate = response.locals.candidate as CandidateContext
  const assessments = await query(`SELECT s.id,s.title,s.description,s.duration_minutes AS "durationMinutes",
      s.passing_score AS "passingScore",s.job_id AS "jobId",j.title AS "jobTitle",
      (SELECT COUNT(*)::int FROM assessment_questions q WHERE q.assessment_id=s.id) AS "questionCount",
      application.reference AS "applicationReference",application.status AS "applicationStatus",
      application.payment_status AS "paymentStatus",
      attempt.score,attempt.total,attempt.percentage,attempt.passed,attempt.submitted_at AS "submittedAt"
    FROM assessments s
    JOIN jobs j ON j.id=s.job_id
    LEFT JOIN LATERAL (
      SELECT a.reference,a.status,a.payment_status
      FROM applications a
      WHERE a.job_id=s.job_id AND (a.candidate_id=$1 OR lower(a.email)=lower($2))
      ORDER BY a.created_at DESC LIMIT 1
    ) application ON true
    LEFT JOIN assessment_attempts attempt ON attempt.assessment_id=s.id AND attempt.candidate_id=$1
    WHERE s.active=true AND j.active=true
    ORDER BY j.created_at,j.title`, [candidate.id, candidate.email]) as Array<Record<string, unknown>>
  response.json({
    assessments: assessments.map(({ score, total, percentage, passed, submittedAt, ...assessment }) => ({
      ...assessment,
      previousAttempt: submittedAt ? { score, total, percentage, passed, submittedAt } : null,
    })),
  })
}))

app.get('/api/assessments/:id', requireCandidate, asyncRoute(async (request, response) => {
  const candidate = response.locals.candidate as CandidateContext
  const assessment = await queryOne(`SELECT s.id,s.title,s.description,s.duration_minutes AS "durationMinutes",
      s.passing_score AS "passingScore",s.job_id AS "jobId",j.title AS "jobTitle",
      application.reference AS "applicationReference"
    FROM assessments s
    JOIN jobs j ON j.id=s.job_id
    LEFT JOIN LATERAL (
      SELECT a.reference
      FROM applications a
      WHERE a.job_id=s.job_id AND (a.candidate_id=$2 OR lower(a.email)=lower($3))
      ORDER BY a.created_at DESC LIMIT 1
    ) application ON true
    WHERE s.id=$1 AND s.active=true AND j.active=true`, [request.params.id, candidate.id, candidate.email]) as
    (Record<string, unknown> & { applicationReference: string | null }) | undefined
  if (!assessment) { response.status(404).json({ error: 'Online test not found.' }); return }
  if (!assessment.applicationReference) {
    response.status(403).json({ error: 'Apply for this role before taking its online test.' })
    return
  }
  const questions = (await query(`SELECT id,prompt,options FROM assessment_questions WHERE assessment_id=$1 ORDER BY sort_order`,
    [request.params.id])) as Array<{ id: string; prompt: string; options: string }>
  if (questions.length !== 20) {
    response.status(503).json({ error: 'This role test is being configured. Please try again later.' })
    return
  }
  const previousAttempt = await queryOne(`SELECT score,total,percentage,passed,submitted_at AS "submittedAt"
    FROM assessment_attempts WHERE assessment_id=$1 AND candidate_id=$2`, [request.params.id, candidate.id])
  response.json({ assessment: { ...assessment, questions: questions.map((question) => ({ ...question, options: JSON.parse(question.options) as string[] })), previousAttempt: previousAttempt ?? null } })
}))

app.post('/api/assessments/:id/attempts', requireCandidate, asyncRoute(async (request, response) => {
  const parsed = assessmentAttemptSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'Answer every test question before submitting.' }); return }
  const candidate = response.locals.candidate as CandidateContext
  const assessment = await queryOne(`SELECT s.passing_score,s.job_id,j.title AS job_title,
      (SELECT a.reference FROM applications a
       WHERE a.job_id=s.job_id AND (a.candidate_id=$2 OR lower(a.email)=lower($3))
       ORDER BY a.created_at DESC LIMIT 1) AS application_reference
    FROM assessments s JOIN jobs j ON j.id=s.job_id
    WHERE s.id=$1 AND s.active=true AND j.active=true`, [request.params.id, candidate.id, candidate.email]) as
    { passing_score: number; job_id: string; job_title: string; application_reference: string | null } | undefined
  if (!assessment) { response.status(404).json({ error: 'Online test not found.' }); return }
  if (!assessment.application_reference) {
    response.status(403).json({ error: 'Apply for this role before taking its online test.' })
    return
  }
  const existing = await queryOne('SELECT id FROM assessment_attempts WHERE assessment_id=$1 AND candidate_id=$2', [request.params.id, candidate.id])
  if (existing) { response.status(409).json({ error: 'Your verified result is already saved for this test.' }); return }
  const questions = (await query('SELECT id,correct_index FROM assessment_questions WHERE assessment_id=$1 ORDER BY sort_order',
    [request.params.id])) as Array<{ id: string; correct_index: number }>
  if (questions.length !== 20) {
    response.status(503).json({ error: 'This role test is being configured. Please try again later.' }); return
  }
  if (questions.some((question) => parsed.data.answers[question.id] === undefined) || Object.keys(parsed.data.answers).length !== questions.length) {
    response.status(422).json({ error: 'Answer every test question before submitting.' }); return
  }
  const score = questions.reduce((total, question) => total + (parsed.data.answers[question.id] === question.correct_index ? 1 : 0), 0)
  const percentage = Math.round((score / questions.length) * 100)
  const passed = percentage >= assessment.passing_score
  const submittedAt = new Date().toISOString()
  await query(`INSERT INTO assessment_attempts (id,assessment_id,candidate_id,answers,score,total,percentage,passed,submitted_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [randomUUID(), request.params.id, candidate.id, JSON.stringify(parsed.data.answers), score, questions.length, percentage, passed, submittedAt])
  await query(`INSERT INTO audit_logs (actor_type,actor_id,action,entity_type,entity_id,metadata)
    VALUES ('candidate',$1,'assessment.completed','assessment',$2,$3)`,
    [candidate.id, request.params.id, JSON.stringify({
      score, total: questions.length, percentage, passed,
      jobId: assessment.job_id, jobTitle: assessment.job_title, applicationReference: assessment.application_reference,
    })])
  response.status(201).json({ result: { score, total: questions.length, percentage, passed, submittedAt } })
}))

// Reuse an existing stable slot for (job, candidate); otherwise reserve the next one. Retained across reapplications.
async function assignSlot(jobId: string, candidateKey: string) {
  return transaction(async (client) => {
    const existing = (await client.query('SELECT slot_number FROM application_slots WHERE job_id=$1 AND candidate_key=$2', [jobId, candidateKey])).rows[0] as { slot_number: number } | undefined
    if (existing) return existing.slot_number
    const next = ((await client.query('SELECT COALESCE(MAX(slot_number),0)+1 AS n FROM application_slots WHERE job_id=$1', [jobId])).rows[0] as { n: number }).n
    await client.query('INSERT INTO application_slots (job_id,candidate_key,slot_number) VALUES ($1,$2,$3)', [jobId, candidateKey, next])
    return next
  })
}

const providerLabels: Record<string, string> = { paypal: 'PayPal', stripe: 'Card (Stripe)', binance_pay: 'Binance Pay', payoneer: 'Payoneer' }

async function getFee() {
  const rows = await query(`SELECT key,value FROM app_settings WHERE key IN ('application_fee_usd','fee_currency')`) as Array<{ key: string; value: string }>
  const map = Object.fromEntries(rows.map((row) => [row.key, row.value]))
  return { amount: map.application_fee_usd ?? config.APPLICATION_FEE_USD, currency: map.fee_currency ?? 'USD' }
}

async function providerEnabled(provider: string) {
  const row = await queryOne('SELECT enabled FROM payment_config WHERE provider=$1', [provider]) as { enabled: boolean } | undefined
  return Boolean(row?.enabled)
}

app.get('/api/payment-providers', asyncRoute(async (_request, response) => {
  const fee = await getFee()
  const rows = await query(`SELECT provider, enabled, mode FROM payment_config ORDER BY provider`) as Array<{ provider: string; enabled: boolean; mode: string }>
  const providers = rows
    .filter((row) => row.provider in providerLabels)
    .map((row) => ({
      id: row.provider,
      label: providerLabels[row.provider],
      // PayPal/Stripe also need real credentials present in env; the DB flag only controls visibility.
      available: row.enabled && (row.provider === 'paypal' ? paypalConfigured : row.provider === 'stripe' ? stripeConfigured : true),
      mode: row.mode,
    }))
  response.json({ fee, providers })
}))

app.get('/api/announcements/active', asyncRoute(async (_request, response) => {
  const row = await queryOne(`SELECT id,title,body,link_url AS "linkUrl" FROM announcements
    WHERE enabled = true AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at >= now())
    ORDER BY updated_at DESC LIMIT 1`)
  response.json({ announcement: row ?? null })
}))

app.get('/api/support-contact', asyncRoute(async (_request, response) => {
  const rows = await query(`SELECT channel, value FROM messaging_config WHERE active = true AND purpose='support'`) as Array<{ channel: string; value: string }>
  const whatsapp = rows.find((row) => row.channel === 'whatsapp')?.value ?? config.SUPPORT_WHATSAPP
  const email = rows.find((row) => row.channel === 'email')?.value ?? config.SUPPORT_EMAIL
  response.json({ whatsapp, email })
}))

app.post('/api/complaints', asyncRoute(async (request, response) => {
  const parsed = complaintCreateSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(422).json({ error: 'Review the complaint fields and provide enough detail.', fields: parsed.error.flatten().fieldErrors })
    return
  }
  const id = randomUUID()
  let reference = publicReference('CMP')
  while (await queryOne('SELECT 1 FROM complaints WHERE reference=$1', [reference])) reference = publicReference('CMP')
  const complaint = {
    id,
    reference,
    name: parsed.data.name,
    email: parsed.data.email,
    whatsapp: parsed.data.whatsapp || null,
    applicationReference: parsed.data.applicationReference || null,
    category: parsed.data.category,
    preferredReply: parsed.data.preferredReply,
    message: parsed.data.message,
  }
  await transaction(async (client) => {
    await client.query(`INSERT INTO complaints (
      id,reference,name,email,whatsapp,application_reference,category,preferred_reply,message
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [
      complaint.id, complaint.reference, complaint.name, complaint.email, complaint.whatsapp,
      complaint.applicationReference, complaint.category, complaint.preferredReply, complaint.message,
    ])
    await client.query(`INSERT INTO audit_logs (actor_type,action,entity_type,entity_id,metadata)
      VALUES ('visitor','complaint.created','complaint',$1,$2)`,
    [complaint.id, JSON.stringify({ reference: complaint.reference, category: complaint.category })])
  })
  await notifyAdminOfComplaint(complaint).catch((error) => {
    request.log.warn({ err: error, complaintId: id }, 'Complaint saved but admin notification dispatch failed')
  })
  response.status(201).json({ reference, status: 'new' })
}))

app.post('/api/complaint-status', statusLimiter, asyncRoute(async (request, response) => {
  const parsed = complaintStatusSchema.safeParse(request.body)
  if (!parsed.success) { response.status(400).json({ error: 'No matching complaint found.' }); return }
  const complaint = await queryOne(`SELECT reference,category,status,admin_response AS "adminResponse",
      created_at AS "submittedAt",updated_at AS "updatedAt"
    FROM complaints WHERE reference=$1 AND lower(email)=lower($2)`, [parsed.data.reference, parsed.data.email])
  if (!complaint) { response.status(404).json({ error: 'No matching complaint found.' }); return }
  response.json({ complaint })
}))

app.post('/api/applications', requireCandidate, upload.fields([
  { name: 'resume', maxCount: 1 },
  { name: 'identityDocument', maxCount: 1 },
  { name: 'identityDocumentBack', maxCount: 1 },
  { name: 'profilePicture', maxCount: 1 },
  { name: 'otherDocument', maxCount: 1 },
]), asyncRoute(async (request, response) => {
  const candidate = response.locals.candidate as CandidateContext
  if (typeof request.body.payload !== 'string') {
    response.status(400).json({ error: 'Application data is required.' })
    return
  }
  let raw: unknown
  try { raw = JSON.parse(request.body.payload) } catch { response.status(400).json({ error: 'Invalid application data.' }); return }
  const parsed = applicationSchema.safeParse(raw)
  if (!parsed.success) {
    response.status(422).json({ error: 'Please review the highlighted application fields.', fields: parsed.error.flatten().fieldErrors })
    return
  }
  const job = await queryOne('SELECT id FROM jobs WHERE id=$1 AND active = true', [parsed.data.jobId])
  if (!job) { response.status(422).json({ error: 'Selected role is unavailable.' }); return }

  // Validate custom answers against the job's configured questions.
  const questions = await jobQuestions(parsed.data.jobId)
  const answers = parsed.data.customAnswers ?? {}
  for (const question of questions) {
    const value = answers[question.id]
    const missing = value === undefined || value === '' || value === null
    if (question.required && missing) { response.status(422).json({ error: `Please answer: ${question.label}` }); return }
    if (!missing && question.fieldType === 'select' && question.options && !question.options.includes(String(value))) {
      response.status(422).json({ error: `Invalid choice for: ${question.label}` }); return
    }
  }
  const cleanAnswers = Object.fromEntries(questions.filter((q) => answers[q.id] !== undefined).map((q) => [q.id, answers[q.id]]))

  const files = request.files as Record<string, Express.Multer.File[]> | undefined
  let resumePath: string | null = null
  let identityPath: string | null = null
  let identityBackPath: string | null = null
  let profilePicturePath: string | null = null
  let otherDocumentPath: string | null = null
  try {
    resumePath = await validateAndStoreUpload(files?.resume?.[0])
    identityPath = await validateAndStoreUpload(files?.identityDocument?.[0])
    identityBackPath = await validateAndStoreUpload(files?.identityDocumentBack?.[0])
    profilePicturePath = await validateAndStoreUpload(files?.profilePicture?.[0])
    otherDocumentPath = await validateAndStoreUpload(files?.otherDocument?.[0])
    if (!resumePath) throw new Error('Resume is required')
  } catch (error) {
    await cleanup([resumePath, identityPath, identityBackPath, profilePicturePath, otherDocumentPath])
    request.log.warn({ err: error }, 'Rejected application upload')
    response.status(422).json({ error: 'Upload a valid PDF resume. Identity, profile, and other documents must be PDF, JPG, or PNG (profile picture: JPG or PNG), maximum 5 MB each.' })
    return
  }

  let referredByInvigilatorId: string | null = null
  // Prefer the code typed on the application form; otherwise fall back to the invigilator
  // ID the candidate entered at sign-up.
  let referralCode = parsed.data.referredBy || null
  if (!referralCode) {
    const stored = await queryOne('SELECT referred_by_code FROM candidates WHERE id=$1', [candidate.id]) as { referred_by_code: string | null } | undefined
    referralCode = stored?.referred_by_code || null
  }
  if (referralCode) {
    const invigilator = await queryOne('SELECT id FROM invigilators WHERE reference=$1', [referralCode]) as { id: string } | undefined
    if (!invigilator) {
      if (parsed.data.referredBy) {
        await cleanup([resumePath, identityPath, identityBackPath, profilePicturePath, otherDocumentPath])
        response.status(422).json({ error: 'Invigilator reference not found. Check the INV- code or leave it blank.' })
        return
      }
      // A stale code stored at sign-up should not block the application; just skip the link.
    } else {
      referredByInvigilatorId = invigilator.id
    }
  }

  const slotNumber = await assignSlot(parsed.data.jobId, candidate.id)
  const id = randomUUID()
  let reference = publicReference('APP')
  while (await queryOne('SELECT 1 FROM applications WHERE reference=$1', [reference])) reference = publicReference('APP')
  await transaction(async (client) => {
    await client.query(`INSERT INTO applications (
      id,reference,job_id,candidate_id,slot_number,full_name,email,phone,whatsapp_primary,whatsapp_secondary,referred_by_invigilator_id,
      public_outcome_consent,nationality,country,city,identity_issuing_country,identity_document_type,identity_document_number_encrypted,
      highest_qualification,institution,years_experience,skills,custom_answers,
      resume_path,identity_document_path,identity_back_path,profile_picture_path,other_document_path
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28)`, [
      id, reference, parsed.data.jobId, candidate.id, slotNumber, parsed.data.fullName, candidate.email, parsed.data.phone,
      parsed.data.whatsappPrimary, parsed.data.whatsappSecondary || null, referredByInvigilatorId,
      parsed.data.publicOutcomeConsent, parsed.data.nationality, parsed.data.country, parsed.data.city, parsed.data.identityIssuingCountry,
      parsed.data.identityDocumentType, encryptSensitive(parsed.data.identityDocumentNumber),
      parsed.data.highestQualification, parsed.data.institution, parsed.data.yearsExperience,
      parsed.data.skills || null, Object.keys(cleanAnswers).length ? JSON.stringify(cleanAnswers) : null,
      resumePath, identityPath, identityBackPath, profilePicturePath, otherDocumentPath,
    ])
    if (referredByInvigilatorId) {
      await client.query(`INSERT INTO referrals (id,invigilator_id,application_reference,status)
        VALUES ($1,$2,$3,'verified') ON CONFLICT (application_reference) DO NOTHING`,
        [randomUUID(), referredByInvigilatorId, reference])
    }
    await client.query(`INSERT INTO audit_logs (actor_type,action,entity_type,entity_id,metadata) VALUES ('candidate','application.created','application',$1,$2)`,
      [id, JSON.stringify({ reference, jobId: parsed.data.jobId, slotNumber, referredByInvigilatorId })])
  })
  response.status(201).json({ reference, status: 'Payment pending', next: 'payment' })
}))

app.post('/api/application-status', statusLimiter, asyncRoute(async (request, response) => {
  const parsed = statusSchema.safeParse(request.body)
  if (!parsed.success) { response.status(400).json({ error: 'No matching application found.' }); return }
  const row = await queryOne(`SELECT a.reference,a.status,a.payment_status AS "paymentStatus",a.created_at AS "submittedAt",
      j.id AS "jobId",j.title AS "jobTitle"
    FROM applications a JOIN jobs j ON j.id=a.job_id WHERE a.reference=$1 AND a.email=$2`, [parsed.data.reference, parsed.data.email])
  if (!row) { response.status(404).json({ error: 'No matching application found.' }); return }
  const jobId = (row as { jobId: string }).jobId
  // Surface only the test result for this application's role.
  const test = await queryOne(`SELECT t.passed,t.score,t.total,t.percentage,t.submitted_at AS "submittedAt",
      s.title,s.passing_score AS "passingScore"
    FROM assessment_attempts t
    JOIN assessments s ON s.id=t.assessment_id
    JOIN candidates c ON c.id=t.candidate_id
    WHERE lower(c.email)=lower($1) AND s.job_id=$2
    ORDER BY t.submitted_at DESC LIMIT 1`, [parsed.data.email, jobId])
  response.json({ application: row, test: test ?? null })
}))

app.post('/api/invigilators', asyncRoute(async (request, response) => {
  const parsed = invigilatorSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(422).json({ error: 'Please review the registration fields.', fields: parsed.error.flatten().fieldErrors })
    return
  }
  const existing = await queryOne('SELECT id FROM invigilators WHERE lower(email)=lower($1)', [parsed.data.email])
  if (existing) { response.status(409).json({ error: 'An invigilator profile already uses this email. Please sign in.' }); return }
  const id = randomUUID()
  let reference = publicReference('INV')
  while (await queryOne('SELECT 1 FROM invigilators WHERE reference=$1', [reference])) reference = publicReference('INV')
  await query(`INSERT INTO invigilators (id,reference,full_name,email,phone,country,city,qualification,experience,availability,password_hash)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [id, reference, parsed.data.fullName, parsed.data.email, parsed.data.phone,
    parsed.data.country, parsed.data.city, parsed.data.qualification, parsed.data.experience, parsed.data.availability,
    await hashPassword(parsed.data.password)])
  await createInvigilatorSession(response, id)
  await query(`INSERT INTO audit_logs (actor_type,actor_id,action,entity_type,entity_id,metadata) VALUES ('invigilator',$1,'invigilator.registered','invigilator',$1,$2)`,
    [id, JSON.stringify({ reference })])
  response.status(201).json({ reference, status: 'Submitted' })
}))

app.post('/api/auth/invigilator/login', authIpLimiter, authAccountBackoff, asyncRoute(async (request, response) => {
  const parsed = invigilatorLoginSchema.safeParse(request.body)
  if (!parsed.success) { recordAuthFailure(response); response.status(401).json({ error: 'Invalid email or password.' }); return }
  const invigilator = await queryOne('SELECT id,email,password_hash FROM invigilators WHERE lower(email)=lower($1) ORDER BY created_at DESC LIMIT 1',
    [parsed.data.email]) as { id: string; email: string; password_hash: string | null } | undefined
  if (!invigilator?.password_hash || !await verifyPassword(parsed.data.password, invigilator.password_hash)) {
    recordAuthFailure(response)
    response.status(401).json({ error: 'Invalid email or password.' })
    return
  }
  clearAuthFailures(response)
  await createInvigilatorSession(response, invigilator.id)
  response.json({ email: invigilator.email, status: 'signed_in' })
}))

app.post('/api/auth/invigilator/logout', asyncRoute(async (request, response) => {
  const raw = readCookie(request, 'portal_invigilator')
  if (raw) {
    const tokenHash = createHash('sha256').update(raw).digest('hex')
    await query('DELETE FROM invigilator_sessions WHERE token_hash=$1', [tokenHash])
  }
  response.clearCookie('portal_invigilator', { path: '/' })
  response.json({ status: 'signed_out' })
}))

app.post('/api/auth/invigilator/payout', requireInvigilator, asyncRoute(async (request, response) => {
  const parsed = invigilatorPayoutSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'Review the payout fields.' }); return }
  const context = response.locals.invigilator as InvigilatorContext
  await query(`UPDATE invigilators SET payment_method=$1,account_holder=$2,account_number_encrypted=$3 WHERE id=$4`,
    [parsed.data.paymentMethod, parsed.data.accountHolder, encryptSensitive(parsed.data.accountNumber), context.id])
  await query(`INSERT INTO audit_logs (actor_type,actor_id,action,entity_type,entity_id,metadata)
    VALUES ('invigilator',$1,'invigilator.payout_updated','invigilator',$1,'{}')`, [context.id])
  response.json({ status: 'saved' })
}))

app.post('/api/auth/invigilator/password-reset/request', authIpLimiter, asyncRoute(async (request, response) => {
  const parsed = candidatePasswordResetRequestSchema.safeParse(request.body)
  const uniform = { status: 'sent' as const }
  if (!parsed.success) { response.json(uniform); return }
  const invigilator = await queryOne('SELECT id,email FROM invigilators WHERE lower(email)=lower($1)', [parsed.data.email]) as { id: string; email: string } | undefined
  if (!invigilator) { response.json(uniform); return }
  const token = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const expiresAt = new Date(Date.now() + config.CANDIDATE_PASSWORD_RESET_TTL_MS).toISOString()
  await transaction(async (client) => {
    await client.query('DELETE FROM invigilator_password_reset_tokens WHERE invigilator_id=$1 AND consumed_at IS NULL', [invigilator.id])
    await client.query('INSERT INTO invigilator_password_reset_tokens (id,invigilator_id,token_hash,expires_at) VALUES ($1,$2,$3,$4)',
      [randomUUID(), invigilator.id, tokenHash, expiresAt])
  })
  await sendPasswordResetEmail(invigilator.email, `${config.APP_ORIGIN}/?invigilatorReset=${token}`)
  response.json(uniform)
}))

app.post('/api/auth/invigilator/password-reset/confirm', authIpLimiter, asyncRoute(async (request, response) => {
  const parsed = candidatePasswordResetSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'This reset link is invalid or the new password is too short.' }); return }
  const tokenHash = createHash('sha256').update(parsed.data.token).digest('hex')
  const row = await queryOne(`SELECT id,invigilator_id FROM invigilator_password_reset_tokens
    WHERE token_hash=$1 AND consumed_at IS NULL AND expires_at > now()`, [tokenHash]) as { id: string; invigilator_id: string } | undefined
  if (!row) { response.status(400).json({ error: 'This reset link is invalid or has expired.' }); return }
  await transaction(async (client) => {
    await client.query('UPDATE invigilators SET password_hash=$1 WHERE id=$2', [await hashPassword(parsed.data.password), row.invigilator_id])
    await client.query('UPDATE invigilator_password_reset_tokens SET consumed_at=now() WHERE id=$1', [row.id])
    await client.query('DELETE FROM invigilator_sessions WHERE invigilator_id=$1', [row.invigilator_id])
  })
  response.clearCookie('portal_invigilator', { path: '/' })
  response.json({ status: 'reset' })
}))

app.get('/api/auth/invigilator/me', requireInvigilator, asyncRoute(async (_request, response) => {
  const context = response.locals.invigilator as InvigilatorContext
  const row = await queryOne(`SELECT i.reference,i.full_name AS "fullName",i.email,i.phone,i.country,i.city,i.qualification,
      i.availability,i.payment_method AS "paymentMethod",i.account_holder AS "accountHolder",i.account_number_encrypted AS "accountNumberEncrypted",i.status,
      COUNT(r.id) AS "submittedCount",
      COUNT(r.id) FILTER (WHERE r.status='verified') AS "verifiedCount",
      COUNT(r.id) FILTER (WHERE r.status='claimed') AS "pendingCount",
      COUNT(r.id) FILTER (WHERE r.status IN ('fake','duplicate')) AS "flaggedCount"
    FROM invigilators i LEFT JOIN referrals r ON r.invigilator_id=i.id
    WHERE i.id=$1 GROUP BY i.id`, [context.id]) as Record<string, unknown> | undefined
  if (!row) { response.status(404).json({ error: 'Invigilator profile not found.' }); return }
  let accountNumberMasked: string | null = null
  if (typeof row.accountNumberEncrypted === 'string' && row.accountNumberEncrypted) {
    try { accountNumberMasked = `•••• ${decryptSensitive(row.accountNumberEncrypted).slice(-4)}` } catch { accountNumberMasked = null }
  }
  const referrals = await query(`SELECT r.application_reference AS "applicationReference",r.status,r.created_at AS "claimedAt",
      CASE WHEN r.status IN ('verified','claimed') THEN a.full_name ELSE NULL END AS "applicantName",
      CASE WHEN r.status IN ('verified','claimed') THEN a.status ELSE NULL END AS "applicationStatus"
    FROM referrals r LEFT JOIN applications a ON a.reference=r.application_reference
    WHERE r.invigilator_id=$1 ORDER BY r.created_at DESC`, [context.id])
  const verifiedCount = Number(row.verifiedCount)
  response.json({
    invigilator: {
      reference: row.reference, fullName: row.fullName, email: row.email, phone: row.phone,
      country: row.country, city: row.city, qualification: row.qualification,
      availability: row.availability, status: row.status,
      payout: { method: row.paymentMethod ?? null, accountHolder: row.accountHolder ?? null, accountNumberMasked },
    },
    summary: {
      submitted: Number(row.submittedCount), verified: verifiedCount,
      pending: Number(row.pendingCount), flagged: Number(row.flaggedCount),
      amountOwedUsd: `${verifiedCount}.00`,
    },
    referrals,
  })
}))

app.post('/api/invigilator/referrals', requireInvigilator, asyncRoute(async (request, response) => {
  const parsed = invigilatorReferralSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'Enter valid APP- application numbers.' }); return }
  const invigilator = response.locals.invigilator as InvigilatorContext
  const references = [...new Set(parsed.data.applicationReferences)]
  // Read current ownership once, then classify. A reference is globally unique in
  // referrals, so an already-claimed candidate cannot be moved to another invigilator.
  const ownedRows = await query('SELECT application_reference, invigilator_id FROM referrals WHERE application_reference = ANY($1)',
    [references]) as Array<{ application_reference: string; invigilator_id: string }>
  const ownership = new Map(ownedRows.map((row) => [row.application_reference, row.invigilator_id]))
  const classified = classifyReferralClaims(references, ownership, invigilator.id)
  const toInsert = classified.filter((item) => item.outcome === 'accepted')
  for (const item of toInsert) {
    await query(`INSERT INTO referrals (id,invigilator_id,application_reference)
      VALUES ($1,$2,$3) ON CONFLICT (application_reference) DO NOTHING`, [randomUUID(), invigilator.id, item.reference])
  }
  const accepted = toInsert.length
  const alreadyYours = classified.filter((item) => item.outcome === 'already_yours').length
  const takenByOther = classified.filter((item) => item.outcome === 'taken_by_other').length
  await query(`INSERT INTO audit_logs (actor_type,action,entity_type,entity_id,metadata) VALUES ('invigilator','referrals.claimed','invigilator',$1,$2)`,
    [invigilator.id, JSON.stringify({ submitted: references.length, accepted, alreadyYours, takenByOther })])
  response.status(201).json({
    accepted,
    alreadyYours,
    takenByOther,
    details: classified,
  })
}))

app.post('/api/payments/create', asyncRoute(async (request, response) => {
  const parsed = paymentCreateSchema.safeParse(request.body)
  if (!parsed.success) { response.status(400).json({ error: 'Invalid payment request.' }); return }
  const application = await queryOne('SELECT id,reference,email,payment_status FROM applications WHERE reference=$1 AND email=$2',
    [parsed.data.applicationReference, parsed.data.email]) as { id: string; reference: string; payment_status: string } | undefined
  if (!application) { response.status(404).json({ error: 'Unable to start payment.' }); return }
  if (application.payment_status === 'paid') { response.status(409).json({ error: 'Payment is already complete.' }); return }
  if (!await providerEnabled(parsed.data.provider)) {
    response.status(503).json({ error: 'This payment provider is awaiting merchant activation.' }); return
  }
  if (parsed.data.provider === 'stripe') {
    if (!stripeConfigured) { response.status(503).json({ error: 'Card payments are not configured yet.' }); return }
    const existing = await queryOne(`SELECT id,provider_order_id FROM payments WHERE application_id=$1 AND provider='stripe' AND status='pending' ORDER BY created_at DESC LIMIT 1`,
      [application.id]) as { id: string; provider_order_id?: string } | undefined
    if (existing?.provider_order_id) {
      const session = await retrieveStripeSession(existing.provider_order_id)
      // Reuse a still-open session; settle one that already paid; otherwise retire it and start fresh.
      if (session.status === 'open' && session.url) { response.json({ approvalUrl: session.url, sessionId: session.id }); return }
      if (await applyCompletedStripeSession(session)) { response.status(409).json({ error: 'Payment is already complete.' }); return }
      await query(`UPDATE payments SET status='expired',updated_at=now() WHERE id=$1`, [existing.id])
    }
    const fee = await getFee()
    const created = await createStripeCheckoutSession(application.reference, application.id, fee.amount, fee.currency)
    await query(`INSERT INTO payments (id,application_id,provider,provider_order_id,amount,currency,status) VALUES ($1,$2,'stripe',$3,$4,$5,'pending')`,
      [randomUUID(), application.id, created.sessionId, fee.amount, fee.currency])
    response.status(201).json({ approvalUrl: created.url, sessionId: created.sessionId })
    return
  }
  if (parsed.data.provider !== 'paypal') {
    response.status(501).json({ error: 'Provider activation is incomplete.' })
    return
  }
  if (!paypalConfigured) { response.status(503).json({ error: 'PayPal Sandbox is not configured yet.' }); return }
  const existing = await queryOne(`SELECT provider_order_id FROM payments WHERE application_id=$1 AND provider='paypal' AND status='pending' ORDER BY created_at DESC LIMIT 1`,
    [application.id]) as { provider_order_id?: string } | undefined
  if (existing?.provider_order_id) {
    response.status(409).json({ error: 'A PayPal payment is already pending. Return to PayPal or contact support.' })
    return
  }
  const fee = await getFee()
  const order = await createPayPalOrder(application.reference, application.id, fee.amount, fee.currency)
  await query(`INSERT INTO payments (id,application_id,provider,provider_order_id,amount,currency,status) VALUES ($1,$2,'paypal',$3,$4,$5,'pending')`,
    [randomUUID(), application.id, order.orderId, fee.amount, fee.currency])
  response.status(201).json(order)
}))

async function applyCompletedPayment(provider: 'paypal' | 'stripe', orderId: string, transactionId: string | undefined, amount: string | undefined, currency: string | undefined) {
  // Provider calls happen before this function. Keep the DB transaction short, lock one
  // payment row, and let the unique transaction-ID constraint reject cross-application reuse.
  const appliedApplicationId = await transaction(async (client) => {
    const payment = (await client.query(`SELECT id,application_id,amount,currency,status FROM payments
      WHERE provider=$1 AND provider_order_id=$2 FOR UPDATE`, [provider, orderId])).rows[0] as
      { id: string; application_id: string; amount: string; currency: string; status: string } | undefined
    if (!payment) throw new Error('Payment order not found')
    if (amount && amount !== payment.amount) throw new Error('Payment amount mismatch')
    if (currency && currency !== payment.currency) throw new Error('Payment currency mismatch')
    // Capture/confirm and webhook can race. Only the first locked transaction advances and notifies.
    if (payment.status === 'paid') return null
    if (transactionId) {
      const reused = (await client.query('SELECT id FROM payments WHERE provider_transaction_id=$1 AND id<>$2 LIMIT 1', [transactionId, payment.id])).rows[0]
      if (reused) throw new Error('Payment transaction already used for another application')
    }
    await client.query(`UPDATE payments SET status='paid',provider_transaction_id=COALESCE(provider_transaction_id,$1),verified_at=now(),updated_at=now() WHERE id=$2`,
      [transactionId ?? null, payment.id])
    await client.query(`UPDATE applications SET payment_status='paid',status='submitted',updated_at=now() WHERE id=$1`, [payment.application_id])
    await client.query(`INSERT INTO audit_logs (actor_type,action,entity_type,entity_id,metadata) VALUES ('payment_provider','payment.verified','application',$1,$2)`,
      [payment.application_id, JSON.stringify({ provider, orderId, transactionId })])
    return payment.application_id
  })
  // Notification 1: application submitted + payment received.
  if (appliedApplicationId) void notifyApplicant(appliedApplicationId, 'submitted').catch(() => undefined)
}

// A Checkout Session reports payment_status='paid' once funds are confirmed; amounts arrive in minor units.
async function applyCompletedStripeSession(session: StripeSession) {
  if (session.payment_status !== 'paid') return false
  const currency = session.currency?.toUpperCase()
  const amount = session.amount_total === null || !currency ? undefined : fromMinorUnits(session.amount_total, currency)
  await applyCompletedPayment('stripe', session.id, session.payment_intent ?? undefined, amount, currency)
  return true
}

app.post('/api/payments/paypal/capture', asyncRoute(async (request, response) => {
  const parsed = paymentCaptureSchema.safeParse(request.body)
  if (!parsed.success) { response.status(400).json({ error: 'Invalid PayPal order.' }); return }
  const body = await capturePayPalOrder(parsed.data.orderId) as {
    status?: string
    purchase_units?: Array<{ payments?: { captures?: Array<{ id?: string; status?: string; amount?: { value?: string; currency_code?: string } }> } }>
  }
  const capture = body.purchase_units?.[0]?.payments?.captures?.[0]
  if (body.status !== 'COMPLETED' || capture?.status !== 'COMPLETED') {
    response.status(202).json({ status: 'processing' })
    return
  }
  await applyCompletedPayment('paypal', parsed.data.orderId, capture.id, capture.amount?.value, capture.amount?.currency_code)
  response.json({ status: 'paid' })
}))

app.post('/api/payments/stripe/confirm', asyncRoute(async (request, response) => {
  const parsed = stripeConfirmSchema.safeParse(request.body)
  if (!parsed.success) { response.status(400).json({ error: 'Invalid payment session.' }); return }
  if (!stripeConfigured) { response.status(503).json({ error: 'Card payments are not configured yet.' }); return }
  const session = await retrieveStripeSession(parsed.data.sessionId)
  if (await applyCompletedStripeSession(session)) { response.json({ status: 'paid' }); return }
  response.status(202).json({ status: 'processing' })
}))

app.post('/api/webhooks/paypal', asyncRoute(async (request, response) => {
  const headers = Object.fromEntries(Object.entries(request.headers).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]))
  if (!await verifyPayPalWebhook(headers, request.body)) { response.status(401).json({ error: 'Invalid webhook signature.' }); return }
  const event = request.body as {
    id?: string; event_type?: string
    resource?: { id?: string; status?: string; amount?: { value?: string; currency_code?: string }; supplementary_data?: { related_ids?: { order_id?: string } } }
  }
  if (!event.id || !event.event_type) { response.status(400).json({ error: 'Invalid webhook event.' }); return }
  if (await queryOne(`SELECT 1 FROM webhook_events WHERE provider='paypal' AND event_id=$1`, [event.id])) { response.status(204).end(); return }
  if (event.event_type === 'PAYMENT.CAPTURE.COMPLETED') {
    const orderId = event.resource?.supplementary_data?.related_ids?.order_id
    if (!orderId || event.resource?.status !== 'COMPLETED') throw new Error('Incomplete PayPal capture event')
    await applyCompletedPayment('paypal', orderId, event.resource.id, event.resource.amount?.value, event.resource.amount?.currency_code)
  }
  await query(`INSERT INTO webhook_events (provider,event_id,event_type) VALUES ('paypal',$1,$2)`, [event.id, event.event_type])
  response.status(204).end()
}))

app.post('/api/webhooks/stripe', asyncRoute(async (request, response) => {
  const signature = Array.isArray(request.headers['stripe-signature']) ? request.headers['stripe-signature'][0] : request.headers['stripe-signature']
  if (!verifyStripeWebhook(signature, (request as RequestWithRawBody).rawBody)) { response.status(401).json({ error: 'Invalid webhook signature.' }); return }
  const event = request.body as { id?: string; type?: string; data?: { object?: StripeSession } }
  if (!event.id || !event.type) { response.status(400).json({ error: 'Invalid webhook event.' }); return }
  if (await queryOne(`SELECT 1 FROM webhook_events WHERE provider='stripe' AND event_id=$1`, [event.id])) { response.status(204).end(); return }
  // async_payment_succeeded covers delayed methods (e.g. bank debits) that settle after checkout completes.
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const session = event.data?.object
    if (!session?.id) throw new Error('Incomplete Stripe checkout event')
    await applyCompletedStripeSession(session)
  }
  await query(`INSERT INTO webhook_events (provider,event_id,event_type) VALUES ('stripe',$1,$2)`, [event.id, event.type])
  response.status(204).end()
}))

app.post('/api/auth/candidate/register', authIpLimiter, asyncRoute(async (request, response) => {
  const parsed = candidateRegisterSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'Enter a valid email and a password of at least 12 characters.' }); return }
  // Optional invigilator referral supplied at sign-up: validate it now, store it on the
  // candidate, and auto-apply it to their application later (see /api/applications).
  const referredByCode = parsed.data.referredBy || null
  if (referredByCode) {
    const invigilator = await queryOne('SELECT id FROM invigilators WHERE reference=$1', [referredByCode])
    if (!invigilator) { response.status(422).json({ error: 'Invigilator ID not found. Check the INV- code or leave it blank.' }); return }
  }
  // Uniform response regardless of whether the email already exists, to avoid account enumeration.
  const uniform = { status: 'sent' as const }
  const existing = await queryOne('SELECT id, email_verified_at FROM candidates WHERE email=$1', [parsed.data.email]) as
    { id: string; email_verified_at: string | null } | undefined
  let candidateId: string
  if (existing) {
    if (existing.email_verified_at) { response.json(uniform); return }
    candidateId = existing.id
    await query(`UPDATE candidates SET full_name=$1,phone=$2,city=$3,country=$4,whatsapp=$5,password_hash=$6,
      referred_by_code=COALESCE($7,referred_by_code) WHERE id=$8`, [
      parsed.data.fullName, parsed.data.phone, parsed.data.city, parsed.data.country,
      parsed.data.whatsapp, await hashPassword(parsed.data.password), referredByCode, candidateId,
    ])
  } else {
    candidateId = randomUUID()
    await query('INSERT INTO candidates (id,full_name,email,phone,city,country,whatsapp,password_hash,referred_by_code) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [candidateId, parsed.data.fullName, parsed.data.email, parsed.data.phone, parsed.data.city, parsed.data.country, parsed.data.whatsapp, await hashPassword(parsed.data.password), referredByCode])
  }
  const token = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const verificationCode = randomBytes(4).readUInt32BE(0).toString().slice(0, 6).padStart(6, '0')
  const verificationCodeHash = createHash('sha256').update(verificationCode).digest('hex')
  const bindingValue = randomBytes(32).toString('base64url')
  const bindingHash = createHash('sha256').update(bindingValue).digest('hex')
  const expiresAt = new Date(Date.now() + config.EMAIL_VERIFY_TTL_MS).toISOString()
  await query('INSERT INTO candidate_email_tokens (id,candidate_id,token_hash,verification_code_hash,session_binding,expires_at) VALUES ($1,$2,$3,$4,$5,$6)',
    [randomUUID(), candidateId, tokenHash, verificationCodeHash, bindingHash, expiresAt])
  response.cookie('portal_verify', bindingValue, { httpOnly: true, secure: config.NODE_ENV === 'production', sameSite: 'strict', maxAge: config.EMAIL_VERIFY_TTL_MS, path: '/' })
  await sendVerificationEmail(parsed.data.email, `${config.APP_ORIGIN}/?verify=${token}`, verificationCode)
  await query(`INSERT INTO audit_logs (actor_type,action,entity_type,entity_id,metadata) VALUES ('candidate','candidate.register','candidate',$1,$2)`,
    [candidateId, JSON.stringify({ email: parsed.data.email })])
  response.json(uniform)
}))

app.post('/api/auth/candidate/verify-code', authIpLimiter, asyncRoute(async (request, response) => {
  const parsed = candidateVerifyCodeSchema.safeParse(request.body)
  if (!parsed.success) { response.status(400).json({ error: 'Enter the six-digit verification code.' }); return }
  const codeHash = createHash('sha256').update(parsed.data.code).digest('hex')
  const row = await queryOne(`SELECT t.id,t.candidate_id,t.verification_code_hash FROM candidate_email_tokens t
    JOIN candidates c ON c.id=t.candidate_id
    WHERE c.email=$1 AND t.consumed_at IS NULL AND t.expires_at > now()
    ORDER BY t.created_at DESC LIMIT 1`, [parsed.data.email]) as { id: string; candidate_id: string; verification_code_hash: string | null } | undefined
  if (!row?.verification_code_hash || !timingSafeEqualHex(row.verification_code_hash, codeHash)) {
    response.status(400).json({ error: 'Verification code is invalid or expired.' }); return
  }
  await transaction(async (client) => {
    await client.query('UPDATE candidate_email_tokens SET consumed_at=now() WHERE id=$1', [row.id])
    await client.query('UPDATE candidates SET email_verified_at=COALESCE(email_verified_at, now()) WHERE id=$1', [row.candidate_id])
    await client.query(`INSERT INTO audit_logs (actor_type,action,entity_type,entity_id,metadata) VALUES ('candidate','candidate.verified_by_code','candidate',$1,'{}')`, [row.candidate_id])
  })
  response.clearCookie('portal_verify', { path: '/' })
  response.json({ status: 'verified' })
}))

app.post('/api/auth/candidate/verify', authIpLimiter, asyncRoute(async (request, response) => {
  const parsed = verifyEmailSchema.safeParse(request.body)
  if (!parsed.success) { response.status(400).json({ error: 'This verification link is invalid or has expired.' }); return }
  const binding = readCookie(request, 'portal_verify')
  if (!binding) { response.status(400).json({ error: 'Open the verification link in the same browser you used to register.' }); return }
  const tokenHash = createHash('sha256').update(parsed.data.token).digest('hex')
  const bindingHash = createHash('sha256').update(binding).digest('hex')
  const row = await queryOne('SELECT id, candidate_id, session_binding FROM candidate_email_tokens WHERE token_hash=$1 AND consumed_at IS NULL AND expires_at > now()',
    [tokenHash]) as { id: string; candidate_id: string; session_binding: string } | undefined
  if (!row || !timingSafeEqualHex(row.session_binding, bindingHash)) {
    response.status(400).json({ error: 'This verification link is invalid or has expired.' }); return
  }
  await transaction(async (client) => {
    await client.query('UPDATE candidate_email_tokens SET consumed_at=now() WHERE id=$1', [row.id])
    await client.query('UPDATE candidates SET email_verified_at=COALESCE(email_verified_at, now()) WHERE id=$1', [row.candidate_id])
    await client.query(`INSERT INTO audit_logs (actor_type,action,entity_type,entity_id,metadata) VALUES ('candidate','candidate.verified','candidate',$1,'{}')`, [row.candidate_id])
  })
  response.clearCookie('portal_verify', { path: '/' })
  response.json({ status: 'verified' })
}))

app.post('/api/auth/candidate/login', authIpLimiter, authAccountBackoff, asyncRoute(async (request, response) => {
  const parsed = candidateLoginSchema.safeParse(request.body)
  if (!parsed.success) { recordAuthFailure(response); response.status(401).json({ error: 'Invalid email or password.' }); return }
  const candidate = await queryOne('SELECT id, password_hash, email, email_verified_at FROM candidates WHERE email=$1', [parsed.data.email]) as
    { id: string; password_hash: string; email: string; email_verified_at: string | null } | undefined
  if (!candidate || !await verifyPassword(parsed.data.password, candidate.password_hash)) {
    recordAuthFailure(response)
    response.status(401).json({ error: 'Invalid email or password.' })
    return
  }
  if (!candidate.email_verified_at) {
    response.status(403).json({ error: 'Verify your email address before signing in. Check your inbox for the six-digit code.' })
    return
  }
  clearAuthFailures(response)
  const token = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const expiresAt = new Date(Date.now() + config.CANDIDATE_SESSION_TTL_MS).toISOString()
  await query('INSERT INTO candidate_sessions (id,candidate_id,token_hash,expires_at) VALUES ($1,$2,$3,$4)', [randomUUID(), candidate.id, tokenHash, expiresAt])
  response.cookie('portal_candidate', token, { httpOnly: true, secure: config.NODE_ENV === 'production', sameSite: 'strict', maxAge: config.CANDIDATE_SESSION_TTL_MS, path: '/' })
  response.json({ email: candidate.email })
}))

app.post('/api/auth/candidate/password-reset/request', authIpLimiter, asyncRoute(async (request, response) => {
  const parsed = candidatePasswordResetRequestSchema.safeParse(request.body)
  const uniform = { status: 'sent' as const }
  if (!parsed.success) { response.json(uniform); return }
  const candidate = await queryOne('SELECT id,email,email_verified_at FROM candidates WHERE email=$1', [parsed.data.email]) as
    { id: string; email: string; email_verified_at: string | null } | undefined
  if (!candidate?.email_verified_at) { response.json(uniform); return }
  const token = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const expiresAt = new Date(Date.now() + config.CANDIDATE_PASSWORD_RESET_TTL_MS).toISOString()
  await transaction(async (client) => {
    await client.query('DELETE FROM candidate_password_reset_tokens WHERE candidate_id=$1 AND consumed_at IS NULL', [candidate.id])
    await client.query('INSERT INTO candidate_password_reset_tokens (id,candidate_id,token_hash,expires_at) VALUES ($1,$2,$3,$4)',
      [randomUUID(), candidate.id, tokenHash, expiresAt])
    await client.query(`INSERT INTO audit_logs (actor_type,action,entity_type,entity_id,metadata) VALUES ('candidate','candidate.password_reset_requested','candidate',$1,'{}')`, [candidate.id])
  })
  await sendPasswordResetEmail(candidate.email, `${config.APP_ORIGIN}/?reset=${token}`)
  response.json(uniform)
}))

app.post('/api/auth/candidate/password-reset/confirm', authIpLimiter, asyncRoute(async (request, response) => {
  const parsed = candidatePasswordResetSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'This reset link is invalid or the new password is too short.' }); return }
  const tokenHash = createHash('sha256').update(parsed.data.token).digest('hex')
  const row = await queryOne(`SELECT id,candidate_id FROM candidate_password_reset_tokens
    WHERE token_hash=$1 AND consumed_at IS NULL AND expires_at > now()`, [tokenHash]) as
    { id: string; candidate_id: string } | undefined
  if (!row) { response.status(400).json({ error: 'This reset link is invalid or has expired.' }); return }
  await transaction(async (client) => {
    await client.query('UPDATE candidates SET password_hash=$1 WHERE id=$2', [await hashPassword(parsed.data.password), row.candidate_id])
    await client.query('UPDATE candidate_password_reset_tokens SET consumed_at=now() WHERE id=$1', [row.id])
    await client.query('DELETE FROM candidate_sessions WHERE candidate_id=$1', [row.candidate_id])
    await client.query(`INSERT INTO audit_logs (actor_type,action,entity_type,entity_id,metadata) VALUES ('candidate','candidate.password_reset_completed','candidate',$1,'{}')`, [row.candidate_id])
  })
  response.clearCookie('portal_candidate', { path: '/' })
  response.json({ status: 'reset' })
}))

app.post('/api/auth/candidate/logout', asyncRoute(async (request, response) => {
  const raw = readCookie(request, 'portal_candidate')
  if (raw) {
    const tokenHash = createHash('sha256').update(raw).digest('hex')
    await query('DELETE FROM candidate_sessions WHERE token_hash=$1', [tokenHash])
  }
  response.clearCookie('portal_candidate', { path: '/' })
  response.json({ status: 'signed_out' })
}))

app.get('/api/auth/candidate/me', requireCandidate, (_request, response) => {
  const candidate = response.locals.candidate as CandidateContext
  response.json({ email: candidate.email })
})

// Signed-in candidate dashboard: every application they filed plus their online-test results.
app.get('/api/auth/candidate/overview', requireCandidate, asyncRoute(async (_request, response) => {
  const candidate = response.locals.candidate as CandidateContext
  const applications = await query(`SELECT a.reference,a.status,a.payment_status AS "paymentStatus",
      a.created_at AS "submittedAt",j.id AS "jobId",j.title AS "jobTitle",s.id AS "assessmentId"
    FROM applications a JOIN jobs j ON j.id=a.job_id
    LEFT JOIN assessments s ON s.job_id=j.id AND s.active=true
    WHERE lower(a.email)=lower($1)
    ORDER BY a.created_at DESC`, [candidate.email])
  const tests = await query(`SELECT t.passed,t.score,t.total,t.percentage,t.submitted_at AS "submittedAt",
      s.title,s.passing_score AS "passingScore",s.job_id AS "jobId",j.title AS "jobTitle"
    FROM assessment_attempts t
    JOIN assessments s ON s.id=t.assessment_id
    JOIN jobs j ON j.id=s.job_id
    WHERE t.candidate_id=$1
    ORDER BY t.submitted_at DESC`, [candidate.id])
  response.json({ email: candidate.email, applications, tests })
}))

app.post('/api/auth/login', authIpLimiter, authAccountBackoff, asyncRoute(async (request, response) => {
  const ip = request.ip ?? null
  const userAgent = (Array.isArray(request.headers['user-agent']) ? request.headers['user-agent'][0] : request.headers['user-agent'])?.slice(0, 300) ?? null
  const parsed = loginSchema.safeParse(request.body)
  if (!parsed.success) {
    recordAuthFailure(response)
    const attempted = typeof request.body?.email === 'string' ? request.body.email.slice(0, 254) : null
    await recordLoginEvent(null, attempted, ip, userAgent, 'bad_password', false)
    response.status(401).json({ error: 'Invalid email or password.' })
    return
  }
  const user = await queryOne('SELECT id,password_hash,role,totp_enabled,totp_secret_enc,email,recovery_email FROM admin_users WHERE email=$1 AND active = true', [parsed.data.email]) as
    { id: string; password_hash: string; role: string; totp_enabled: boolean; totp_secret_enc: string | null; email: string; recovery_email: string | null } | undefined
  if (!user || !await verifyPassword(parsed.data.password, user.password_hash)) {
    recordAuthFailure(response)
    await recordLoginEvent(user?.id ?? null, parsed.data.email, ip, userAgent, 'bad_password', false)
    response.status(401).json({ error: 'Invalid email or password.' })
    return
  }

  if (user.totp_enabled) {
    if (!parsed.data.totp && !parsed.data.recoveryCode) {
      response.status(401).json({ error: 'Enter the code from your authenticator app.', mfaRequired: true })
      return
    }
    let secondFactorOk = false
    if (parsed.data.totp && user.totp_secret_enc) {
      try { secondFactorOk = verifyTotp(decryptSensitive(user.totp_secret_enc), parsed.data.totp) } catch { secondFactorOk = false }
    } else if (parsed.data.recoveryCode) {
      secondFactorOk = await consumeRecoveryCode(user.id, parsed.data.recoveryCode)
    }
    if (!secondFactorOk) {
      recordAuthFailure(response)
      await recordLoginEvent(user.id, parsed.data.email, ip, userAgent, 'bad_totp', false)
      response.status(401).json({ error: 'Invalid authenticator or recovery code.', mfaRequired: true })
      return
    }
  }

  clearAuthFailures(response)
  const newDevice = await isNewDevice(user.id, ip, userAgent)
  await recordLoginEvent(user.id, parsed.data.email, ip, userAgent, 'success', newDevice)
  if (newDevice && user.totp_enabled) {
    void sendLoginAlert(user.recovery_email ?? user.email, { ip, userAgent, whenIso: new Date().toISOString() }).catch(() => undefined)
  }
  const token = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString()
  await query('INSERT INTO admin_sessions (id,user_id,token_hash,expires_at) VALUES ($1,$2,$3,$4)', [randomUUID(), user.id, tokenHash, expiresAt])
  response.cookie('portal_session', token, { httpOnly: true, secure: config.NODE_ENV === 'production', sameSite: 'strict', maxAge: 8 * 60 * 60 * 1000, path: '/' })
  response.json({ role: user.role, mfaSetupRequired: !user.totp_enabled })
}))

app.get('/api/admin/me', requireAdminAuthed(), (_request, response) => {
  const admin = response.locals.admin as AdminContext
  response.json({ email: admin.email, role: admin.role, mfaEnabled: admin.totpEnabled })
})

app.post('/api/admin/2fa/setup', requireAdminAuthed(), asyncRoute(async (_request, response) => {
  const admin = response.locals.admin as AdminContext
  if (admin.totpEnabled) { response.status(409).json({ error: 'Two-factor authentication is already enabled.' }); return }
  const secret = generateBase32Secret()
  await query('UPDATE admin_users SET totp_secret_enc=$1 WHERE id=$2', [encryptSensitive(secret), admin.id])
  response.json({ secret, otpauthUri: totpAuthUri(secret, admin.email, config.PORTAL_NAME) })
}))

app.post('/api/admin/2fa/enable', requireAdminAuthed(), asyncRoute(async (request, response) => {
  const admin = response.locals.admin as AdminContext
  const parsed = totpEnableSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'Enter the 6-digit code from your authenticator app.' }); return }
  const row = await queryOne('SELECT totp_secret_enc, totp_enabled FROM admin_users WHERE id=$1', [admin.id]) as
    { totp_secret_enc: string | null; totp_enabled: boolean } | undefined
  if (!row?.totp_secret_enc) { response.status(400).json({ error: 'Start two-factor setup first.' }); return }
  if (row.totp_enabled) { response.status(409).json({ error: 'Two-factor authentication is already enabled.' }); return }
  if (!verifyTotp(decryptSensitive(row.totp_secret_enc), parsed.data.code)) {
    response.status(422).json({ error: 'That code is incorrect. Check your authenticator and try again.' })
    return
  }
  const codes = generateRecoveryCodes()
  await transaction(async (client) => {
    await client.query('UPDATE admin_users SET totp_enabled=true, recovery_email=COALESCE($1, recovery_email) WHERE id=$2', [parsed.data.recoveryEmail ?? null, admin.id])
    await client.query('DELETE FROM admin_recovery_codes WHERE user_id=$1', [admin.id])
    for (const code of codes) {
      await client.query('INSERT INTO admin_recovery_codes (id,user_id,code_hash) VALUES ($1,$2,$3)',
        [randomUUID(), admin.id, createHash('sha256').update(normalizeRecoveryCode(code)).digest('hex')])
    }
    await client.query(`INSERT INTO audit_logs (actor_type,actor_id,action,entity_type,entity_id,metadata) VALUES ('admin',$1,'admin.2fa_enabled','admin_user',$2,'{}')`, [admin.id, admin.id])
  })
  response.json({ recoveryCodes: codes })
}))

app.post('/api/admin/sessions/revoke-all', requireAdminAuthed(), asyncRoute(async (request, response) => {
  const admin = response.locals.admin as AdminContext
  await query('DELETE FROM admin_sessions WHERE user_id=$1', [admin.id])
  await auditAdmin(admin.id, 'admin.sessions_revoked', 'admin_user', admin.id)
  response.clearCookie('portal_session', { path: '/' })
  response.json({ status: 'revoked' })
}))

app.post('/api/admin/change-password', requireAdmin(), asyncRoute(async (request, response) => {
  const admin = response.locals.admin as AdminContext
  const parsed = changePasswordSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'New password must be at least 12 characters.' }); return }
  const row = await queryOne('SELECT password_hash FROM admin_users WHERE id=$1', [admin.id]) as { password_hash: string } | undefined
  if (!row || !await verifyPassword(parsed.data.currentPassword, row.password_hash)) {
    response.status(401).json({ error: 'Your current password is incorrect.' })
    return
  }
  await transaction(async (client) => {
    await client.query('UPDATE admin_users SET password_hash=$1, password_changed_at=now() WHERE id=$2', [await hashPassword(parsed.data.newPassword), admin.id])
    await client.query('DELETE FROM admin_sessions WHERE user_id=$1', [admin.id])
    await client.query(`INSERT INTO audit_logs (actor_type,actor_id,action,entity_type,entity_id,metadata) VALUES ('admin',$1,'admin.password_changed','admin_user',$2,'{}')`, [admin.id, admin.id])
  })
  response.clearCookie('portal_session', { path: '/' })
  response.json({ status: 'password_changed' })
}))

app.post('/api/admin/logout', asyncRoute(async (request, response) => {
  const raw = readCookie(request, 'portal_session')
  if (raw) {
    const tokenHash = createHash('sha256').update(raw).digest('hex')
    await query('DELETE FROM admin_sessions WHERE token_hash=$1', [tokenHash])
  }
  response.clearCookie('portal_session', { path: '/' })
  response.json({ status: 'signed_out' })
}))

app.get('/api/admin/jobs', requireAdmin('admin', 'reviewer'), asyncRoute(async (_request, response) => {
  const jobs = await query(`SELECT id,title,department,location,employment_type AS "employmentType",description,active,created_at AS "createdAt"
    FROM jobs ORDER BY created_at DESC`)
  response.json({ jobs })
}))

app.post('/api/admin/jobs', requireAdmin('admin'), asyncRoute(async (request, response) => {
  const parsed = jobCreateSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'Please review the job fields.', fields: parsed.error.flatten().fieldErrors }); return }
  const admin = response.locals.admin as AdminContext
  const id = randomUUID()
  await query('INSERT INTO jobs (id,title,department,location,employment_type,description,active) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [id, parsed.data.title, parsed.data.department, parsed.data.location, parsed.data.employmentType, parsed.data.description, parsed.data.active ?? true])
  await auditAdmin(admin.id, 'job.created', 'job', id, { title: parsed.data.title })
  response.status(201).json({ id })
}))

const jobColumns: Record<string, string> = {
  title: 'title', department: 'department', location: 'location', employmentType: 'employment_type', description: 'description', active: 'active',
}

app.patch('/api/admin/jobs/:id', requireAdmin('admin'), asyncRoute(async (request, response) => {
  const parsed = jobUpdateSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'Please review the job fields.' }); return }
  const admin = response.locals.admin as AdminContext
  const existing = await queryOne('SELECT id FROM jobs WHERE id=$1', [request.params.id])
  if (!existing) { response.status(404).json({ error: 'Job not found.' }); return }
  const data = parsed.data as Record<string, unknown>
  const sets: string[] = []
  const values: unknown[] = []
  for (const [key, column] of Object.entries(jobColumns)) {
    if (key in data) { values.push(data[key]); sets.push(`${column}=$${values.length}`) }
  }
  values.push(request.params.id)
  await query(`UPDATE jobs SET ${sets.join(',')} WHERE id=$${values.length}`, values)
  await auditAdmin(admin.id, 'job.updated', 'job', request.params.id, data)
  response.json({ status: 'updated' })
}))

app.delete('/api/admin/jobs/:id', requireAdmin('admin'), asyncRoute(async (request, response) => {
  const admin = response.locals.admin as AdminContext
  const referenced = await queryOne('SELECT 1 FROM applications WHERE job_id=$1 LIMIT 1', [request.params.id])
  if (referenced) {
    await query('UPDATE jobs SET active=false WHERE id=$1', [request.params.id])
    await auditAdmin(admin.id, 'job.deactivated', 'job', request.params.id)
    response.json({ status: 'deactivated' })
    return
  }
  await query('DELETE FROM jobs WHERE id=$1', [request.params.id])
  await auditAdmin(admin.id, 'job.deleted', 'job', request.params.id)
  response.json({ status: 'deleted' })
}))

app.get('/api/admin/jobs/:id/questions', requireAdmin('admin'), asyncRoute(async (request, response) => {
  response.json({ questions: await jobQuestions(String(request.params.id)) })
}))

app.post('/api/admin/jobs/:id/questions', requireAdmin('admin'), asyncRoute(async (request, response) => {
  const parsed = jobQuestionSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'Please review the question fields.' }); return }
  const admin = response.locals.admin as AdminContext
  const job = await queryOne('SELECT id FROM jobs WHERE id=$1', [request.params.id])
  if (!job) { response.status(404).json({ error: 'Job not found.' }); return }
  const id = randomUUID()
  await query('INSERT INTO job_questions (id,job_id,label,field_type,options,required,sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [id, request.params.id, parsed.data.label, parsed.data.fieldType, parsed.data.options ? JSON.stringify(parsed.data.options) : null, parsed.data.required ?? false, parsed.data.sortOrder ?? 0])
  await auditAdmin(admin.id, 'job_question.created', 'job', request.params.id, { label: parsed.data.label })
  response.status(201).json({ id })
}))

app.delete('/api/admin/questions/:id', requireAdmin('admin'), asyncRoute(async (request, response) => {
  const admin = response.locals.admin as AdminContext
  await query('DELETE FROM job_questions WHERE id=$1', [request.params.id])
  await auditAdmin(admin.id, 'job_question.deleted', 'job_question', request.params.id)
  response.json({ status: 'deleted' })
}))

app.get('/api/admin/applications', requireAdmin('admin', 'reviewer'), asyncRoute(async (request, response) => {
  const parsed = applicationFilterSchema.safeParse(request.query)
  if (!parsed.success) { response.status(400).json({ error: 'Invalid filters.' }); return }
  const conditions: string[] = []
  const values: unknown[] = []
  if (parsed.data.job) { values.push(parsed.data.job); conditions.push(`a.job_id=$${values.length}`) }
  if (parsed.data.status) { values.push(parsed.data.status); conditions.push(`a.status=$${values.length}`) }
  if (parsed.data.q) {
    values.push(`%${parsed.data.q.toLowerCase()}%`)
    conditions.push(`(LOWER(a.full_name) LIKE $${values.length} OR LOWER(a.email) LIKE $${values.length} OR LOWER(a.reference) LIKE $${values.length})`)
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  // Ordered by stable slot so a rejected-then-reapplied candidate keeps their original position.
  const rows = await query(`SELECT a.id,a.reference,a.slot_number AS "position",a.full_name AS "fullName",a.email,a.status,a.payment_status AS "paymentStatus",a.created_at AS "submittedAt",j.title AS "jobTitle"
    FROM applications a JOIN jobs j ON j.id=a.job_id ${where} ORDER BY a.slot_number ASC NULLS LAST, a.created_at LIMIT 200`, values)
  response.json({ applications: rows })
}))

const documentContentTypes: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' }

app.get('/api/admin/applications/:id', requireAdmin('admin', 'reviewer'), asyncRoute(async (request, response) => {
  const row = await queryOne('SELECT * FROM applications WHERE id=$1', [request.params.id]) as Record<string, unknown> | undefined
  if (!row) { response.status(404).json({ error: 'Application not found.' }); return }
  const jobTitle = (await queryOne('SELECT title FROM jobs WHERE id=$1', [row.job_id]) as { title?: string } | undefined)?.title ?? null
  let identityNumber: string | null = null
  try { identityNumber = decryptSensitive(row.identity_document_number_encrypted as string) } catch { identityNumber = null }
  await auditAdmin((response.locals.admin as AdminContext).id, 'application.viewed', 'application', row.id as string)
  const questions = await jobQuestions(row.job_id as string)
  const answers = row.custom_answers ? JSON.parse(row.custom_answers as string) as Record<string, unknown> : {}
  const customAnswers = questions.filter((q) => answers[q.id] !== undefined).map((q) => ({ label: q.label, value: answers[q.id] }))
  response.json({ application: {
    id: row.id, reference: row.reference, position: row.slot_number, jobTitle, fullName: row.full_name, email: row.email, phone: row.phone,
    whatsappPrimary: row.whatsapp_primary, whatsappSecondary: row.whatsapp_secondary,
    nationality: row.nationality, country: row.country, city: row.city,
    identityIssuingCountry: row.identity_issuing_country, identityDocumentType: row.identity_document_type, identityNumber,
    highestQualification: row.highest_qualification, institution: row.institution, yearsExperience: row.years_experience,
    skills: row.skills, publicOutcomeConsent: Boolean(row.public_outcome_consent), customAnswers,
    status: row.status, paymentStatus: row.payment_status, rejectionReason: row.rejection_reason, submittedAt: row.created_at,
    hasResume: Boolean(row.resume_path), hasIdentityDoc: Boolean(row.identity_document_path),
    hasIdentityBack: Boolean(row.identity_back_path), hasProfilePicture: Boolean(row.profile_picture_path), hasOtherDocument: Boolean(row.other_document_path),
  } })
}))

const documentColumns: Record<string, string> = {
  resume: 'resume_path', identity: 'identity_document_path', identityback: 'identity_back_path', profile: 'profile_picture_path', other: 'other_document_path',
}

app.get('/api/admin/applications/:id/documents/:kind', requireAdmin('admin', 'reviewer'), asyncRoute(async (request, response) => {
  const kind = String(request.params.kind)
  const column = documentColumns[kind]
  if (!column) { response.status(404).json({ error: 'Unknown document.' }); return }
  const row = await queryOne(`SELECT ${column} AS key FROM applications WHERE id=$1`, [request.params.id]) as { key: string | null } | undefined
  if (!row) { response.status(404).json({ error: 'Application not found.' }); return }
  const key = row.key
  if (!key) { response.status(404).json({ error: 'No document on file.' }); return }
  const extension = key.split('.').pop() ?? ''
  const buffer = await storage.get(key)
  await auditAdmin((response.locals.admin as AdminContext).id, 'document.downloaded', 'application', request.params.id, { kind })
  response.setHeader('Content-Type', documentContentTypes[extension] ?? 'application/octet-stream')
  response.setHeader('Content-Disposition', `attachment; filename="${request.params.id}-${kind}.${extension}"`)
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.send(buffer)
}))

app.post('/api/admin/applications/:id/accept', requireAdmin('admin', 'reviewer'), asyncRoute(async (request, response) => {
  const admin = response.locals.admin as AdminContext
  const row = await queryOne('SELECT id,status FROM applications WHERE id=$1', [request.params.id]) as { id: string; status: string } | undefined
  if (!row) { response.status(404).json({ error: 'Application not found.' }); return }
  if (row.status === 'payment_pending') { response.status(409).json({ error: 'This application cannot be decided before payment is complete.' }); return }
  await query(`UPDATE applications SET status='accepted', rejection_reason=NULL, updated_at=now() WHERE id=$1`, [request.params.id])
  await auditAdmin(admin.id, 'application.accepted', 'application', request.params.id)
  void notifyApplicant(String(request.params.id), 'accepted').catch(() => undefined)
  response.json({ status: 'accepted' })
}))

app.post('/api/admin/applications/:id/reject', requireAdmin('admin', 'reviewer'), asyncRoute(async (request, response) => {
  const parsed = rejectSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'A rejection reason is required (3-500 characters).' }); return }
  const admin = response.locals.admin as AdminContext
  const row = await queryOne('SELECT id,status FROM applications WHERE id=$1', [request.params.id]) as { id: string; status: string } | undefined
  if (!row) { response.status(404).json({ error: 'Application not found.' }); return }
  if (row.status === 'payment_pending') { response.status(409).json({ error: 'This application cannot be decided before payment is complete.' }); return }
  await query(`UPDATE applications SET status='rejected', rejection_reason=$1, updated_at=now() WHERE id=$2`, [parsed.data.reason, request.params.id])
  await auditAdmin(admin.id, 'application.rejected', 'application', request.params.id, { reason: parsed.data.reason })
  void notifyApplicant(String(request.params.id), 'rejected', parsed.data.reason).catch(() => undefined)
  response.json({ status: 'rejected' })
}))

app.get('/api/admin/complaints', requireAdmin('admin', 'reviewer'), asyncRoute(async (request, response) => {
  const allowedStatuses = new Set(['new', 'in_review', 'resolved', 'closed'])
  const requestedStatus = typeof request.query.status === 'string' ? request.query.status : ''
  if (requestedStatus && !allowedStatuses.has(requestedStatus)) {
    response.status(400).json({ error: 'Invalid complaint status.' })
    return
  }
  const values: unknown[] = []
  const where = requestedStatus ? 'WHERE status=$1' : ''
  if (requestedStatus) values.push(requestedStatus)
  const complaints = await query(`SELECT id,reference,name,email,whatsapp,application_reference AS "applicationReference",
      category,preferred_reply AS "preferredReply",message,status,admin_response AS "adminResponse",
      created_at AS "submittedAt",updated_at AS "updatedAt"
    FROM complaints ${where} ORDER BY created_at DESC LIMIT 200`, values)
  response.json({ complaints })
}))

app.patch('/api/admin/complaints/:id', requireAdmin('admin', 'reviewer'), asyncRoute(async (request, response) => {
  const parsed = complaintUpdateSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'Provide a valid status or support response.' }); return }
  const admin = response.locals.admin as AdminContext
  const complaint = await queryOne(`UPDATE complaints
    SET status=COALESCE($1,status),admin_response=COALESCE($2,admin_response),updated_at=now()
    WHERE id=$3
    RETURNING id,reference,email,whatsapp,status,admin_response AS "adminResponse"`, [
    parsed.data.status ?? null, parsed.data.adminResponse ?? null, request.params.id,
  ]) as { id: string; reference: string; email: string; whatsapp: string | null; status: string; adminResponse: string | null } | undefined
  if (!complaint) { response.status(404).json({ error: 'Complaint not found.' }); return }
  await auditAdmin(admin.id, 'complaint.updated', 'complaint', complaint.id, { status: complaint.status })
  void notifyComplainantOfUpdate(complaint).catch((error) => {
    request.log.warn({ err: error, complaintId: complaint.id }, 'Complaint updated but applicant notification failed')
  })
  response.json({ complaint })
}))

app.get('/api/admin/audit', requireAdmin('admin'), asyncRoute(async (_request, response) => {
  const events = await query(`SELECT id,actor_type AS "actorType",actor_id AS "actorId",action,entity_type AS "entityType",entity_id AS "entityId",metadata,created_at AS "createdAt"
    FROM audit_logs ORDER BY id DESC LIMIT 200`)
  response.json({ events })
}))

app.get('/api/admin/invigilators', requireAdmin('admin', 'reviewer'), asyncRoute(async (_request, response) => {
  const rows = await query(`SELECT i.id, i.reference, i.full_name AS "fullName", i.email, i.payment_method AS "paymentMethod",
      i.account_holder AS "accountHolder", i.account_number_encrypted AS "accountNumberEncrypted",
      COUNT(r.id) AS "claimedTotal",
      COUNT(r.id) FILTER (WHERE r.status='verified') AS "verifiedCount",
      COUNT(r.id) FILTER (WHERE r.status='fake') AS "fakeCount",
      COUNT(r.id) FILTER (WHERE r.status='duplicate') AS "duplicateCount",
      COUNT(r.id) FILTER (WHERE r.status='claimed') AS "pendingCount"
    FROM invigilators i LEFT JOIN referrals r ON r.invigilator_id = i.id
    GROUP BY i.id ORDER BY "verifiedCount" DESC, i.created_at DESC`) as Array<Record<string, unknown>>
  response.json({ invigilators: rows.map((row) => {
    let accountNumberMasked: string | null = null
    if (typeof row.accountNumberEncrypted === 'string' && row.accountNumberEncrypted) {
      try { accountNumberMasked = `····${decryptSensitive(row.accountNumberEncrypted).slice(-4)}` } catch { accountNumberMasked = null }
    }
    return {
      id: row.id, reference: row.reference, fullName: row.fullName, email: row.email,
      paymentMethod: row.paymentMethod ?? null,
      accountHolder: row.accountHolder ?? null,
      accountNumberMasked,
      claimedTotal: Number(row.claimedTotal), verifiedCount: Number(row.verifiedCount),
      fakeCount: Number(row.fakeCount), duplicateCount: Number(row.duplicateCount), pendingCount: Number(row.pendingCount),
      amountOwedUsd: `${Number(row.verifiedCount)}.00`,
    }
  }) })
}))

app.post('/api/admin/referrals/verify', requireAdmin('admin', 'reviewer'), asyncRoute(async (_request, response) => {
  const admin = response.locals.admin as AdminContext
  const claims = (await query(`SELECT id, invigilator_id AS "invigilatorId", application_reference AS "applicationReference", created_at AS "createdAt" FROM referrals`)) as
    Array<{ id: string; invigilatorId: string; applicationReference: string; createdAt: Date }>
  const referenced = [...new Set(claims.map((c) => c.applicationReference))]
  const applications = new Map<string, { referredById: string | null }>()
  if (referenced.length) {
    const rows = (await query(`SELECT reference, referred_by_invigilator_id AS "referredById" FROM applications WHERE reference = ANY($1)`, [referenced])) as
      Array<{ reference: string; referredById: string | null }>
    for (const row of rows) applications.set(row.reference, { referredById: row.referredById })
  }
  const statuses = resolveClaimStatuses(claims, applications)
  let updated = 0
  for (const [id, status] of statuses) {
    const changed = await query('UPDATE referrals SET status=$1 WHERE id=$2 AND status<>$1 RETURNING id', [status, id])
    updated += changed.length
  }
  await auditAdmin(admin.id, 'referrals.verified', 'referrals', 'all', { total: claims.length, updated })
  response.json({ total: claims.length, updated })
}))

app.get('/api/admin/invigilators/:id/referrals', requireAdmin('admin', 'reviewer'), asyncRoute(async (request, response) => {
  const rows = await query(`SELECT r.application_reference AS "applicationReference", r.status, r.created_at AS "claimedAt",
      a.full_name AS "applicantName", a.status AS "applicationStatus"
    FROM referrals r LEFT JOIN applications a ON a.reference = r.application_reference
    WHERE r.invigilator_id=$1 ORDER BY r.created_at DESC`, [request.params.id])
  response.json({ referrals: rows })
}))

// ---- Payment configuration (admin + payment_staff) ----
app.get('/api/admin/config/payments', requireAdmin('admin', 'payment_staff'), asyncRoute(async (_request, response) => {
  const fee = await getFee()
  const providers = await query(`SELECT provider, enabled, mode FROM payment_config ORDER BY provider`)
  response.json({ fee, providers })
}))

app.put('/api/admin/config/payments', requireAdmin('admin', 'payment_staff'), asyncRoute(async (request, response) => {
  const parsed = paymentConfigSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'Please review the payment configuration fields.' }); return }
  const admin = response.locals.admin as AdminContext
  await transaction(async (client) => {
    if (parsed.data.fee) {
      await client.query(`UPDATE app_settings SET value=$1, updated_by=$2, updated_at=now() WHERE key='application_fee_usd'`, [parsed.data.fee.amount, admin.id])
      await client.query(`UPDATE app_settings SET value=$1, updated_by=$2, updated_at=now() WHERE key='fee_currency'`, [parsed.data.fee.currency, admin.id])
    }
    for (const provider of parsed.data.providers ?? []) {
      await client.query(`UPDATE payment_config SET enabled=$1, mode=COALESCE($2, mode),
        account_ref_enc=CASE WHEN $3::text IS NULL THEN account_ref_enc ELSE $4 END, updated_by=$5, updated_at=now() WHERE provider=$6`,
        [provider.enabled, provider.mode ?? null, provider.accountRef ?? null, provider.accountRef ? encryptSensitive(provider.accountRef) : null, admin.id, provider.provider])
    }
  })
  await auditAdmin(admin.id, 'payment_config.updated', 'payment_config', 'all', { fee: parsed.data.fee, providers: parsed.data.providers?.map((p) => p.provider) })
  response.json({ status: 'updated' })
}))

// ---- Messaging configuration: WhatsApp numbers + email senders (admin) ----
app.get('/api/admin/config/messaging', requireAdmin('admin'), asyncRoute(async (_request, response) => {
  const rows = await query(`SELECT id, channel, purpose, value, active FROM messaging_config ORDER BY channel, purpose`)
  response.json({ entries: rows })
}))

app.post('/api/admin/config/messaging', requireAdmin('admin'), asyncRoute(async (request, response) => {
  const parsed = messagingConfigSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'Please review the messaging fields.' }); return }
  const admin = response.locals.admin as AdminContext
  const id = randomUUID()
  await query('INSERT INTO messaging_config (id,channel,purpose,value,active,updated_by) VALUES ($1,$2,$3,$4,$5,$6)',
    [id, parsed.data.channel, parsed.data.purpose, parsed.data.value, parsed.data.active ?? true, admin.id])
  await auditAdmin(admin.id, 'messaging_config.created', 'messaging_config', id, { channel: parsed.data.channel, purpose: parsed.data.purpose })
  response.status(201).json({ id })
}))

app.delete('/api/admin/config/messaging/:id', requireAdmin('admin'), asyncRoute(async (request, response) => {
  const admin = response.locals.admin as AdminContext
  await query('DELETE FROM messaging_config WHERE id=$1', [request.params.id])
  await auditAdmin(admin.id, 'messaging_config.deleted', 'messaging_config', request.params.id)
  response.json({ status: 'deleted' })
}))

// ---- Announcement popup (admin) ----
function normalizeAnnouncement(data: { title: string; body: string; linkUrl?: string; enabled?: boolean; startsAt?: string; endsAt?: string }) {
  return {
    title: data.title,
    body: data.body,
    linkUrl: data.linkUrl ? data.linkUrl : null,
    enabled: data.enabled ?? false,
    startsAt: data.startsAt ? data.startsAt : null,
    endsAt: data.endsAt ? data.endsAt : null,
  }
}

app.get('/api/admin/announcements', requireAdmin('admin'), asyncRoute(async (_request, response) => {
  const announcements = await query(`SELECT id,title,body,link_url AS "linkUrl",enabled,starts_at AS "startsAt",ends_at AS "endsAt",updated_at AS "updatedAt"
    FROM announcements ORDER BY updated_at DESC`)
  response.json({ announcements })
}))

app.post('/api/admin/announcements', requireAdmin('admin'), asyncRoute(async (request, response) => {
  const parsed = announcementSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'Please review the announcement fields.' }); return }
  const admin = response.locals.admin as AdminContext
  const value = normalizeAnnouncement(parsed.data)
  const id = randomUUID()
  await query('INSERT INTO announcements (id,title,body,link_url,enabled,starts_at,ends_at,updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [id, value.title, value.body, value.linkUrl, value.enabled, value.startsAt, value.endsAt, admin.id])
  await auditAdmin(admin.id, 'announcement.created', 'announcement', id, { title: value.title, enabled: value.enabled })
  response.status(201).json({ id })
}))

app.patch('/api/admin/announcements/:id', requireAdmin('admin'), asyncRoute(async (request, response) => {
  const parsed = announcementSchema.safeParse(request.body)
  if (!parsed.success) { response.status(422).json({ error: 'Please review the announcement fields.' }); return }
  const admin = response.locals.admin as AdminContext
  const existing = await queryOne('SELECT id FROM announcements WHERE id=$1', [request.params.id])
  if (!existing) { response.status(404).json({ error: 'Announcement not found.' }); return }
  const value = normalizeAnnouncement(parsed.data)
  await query('UPDATE announcements SET title=$1,body=$2,link_url=$3,enabled=$4,starts_at=$5,ends_at=$6,updated_by=$7,updated_at=now() WHERE id=$8',
    [value.title, value.body, value.linkUrl, value.enabled, value.startsAt, value.endsAt, admin.id, request.params.id])
  await auditAdmin(admin.id, 'announcement.updated', 'announcement', request.params.id, { title: value.title, enabled: value.enabled })
  response.json({ status: 'updated' })
}))

app.delete('/api/admin/announcements/:id', requireAdmin('admin'), asyncRoute(async (request, response) => {
  const admin = response.locals.admin as AdminContext
  await query('DELETE FROM announcements WHERE id=$1', [request.params.id])
  await auditAdmin(admin.id, 'announcement.deleted', 'announcement', request.params.id)
  response.json({ status: 'deleted' })
}))

const shouldServeStatic = config.NODE_ENV === 'production' || process.env.SERVE_STATIC === 'true'

if (shouldServeStatic && existsSync(resolve('dist'))) {
  app.use(express.static(resolve('dist'), { index: false, maxAge: '1h', etag: true }))
  app.get('*splat', (_request, response) => response.sendFile(resolve('dist/index.html')))
}

app.use((request, response) => {
  request.log.info({ path: request.path }, 'Route not found')
  response.status(404).json({ error: 'The requested resource was not found.' })
})

app.use((error: unknown, request: Request, response: Response, _next: NextFunction) => {
  request.log.error({ err: error }, 'Unhandled request error')
  if (error instanceof SyntaxError) { response.status(400).json({ error: 'Invalid request.' }); return }
  response.status(500).json({ error: 'We could not complete your request. Please try again.' })
})

async function start() {
  await initDb()
  await cleanupExpiredAuthRows().catch((error) => logger.warn({ err: error }, 'Expired auth row cleanup failed'))
  const cleanupTimer = setInterval(() => {
    void cleanupExpiredAuthRows().catch((error) => logger.warn({ err: error }, 'Expired auth row cleanup failed'))
  }, 60 * 60 * 1000)
  cleanupTimer.unref()
  const server = app.listen(config.PORT, config.HOST, () => {
    logger.info({ host: config.HOST, port: config.PORT, paypal: paypalConfigured ? config.PAYPAL_ENV : 'not-configured', storage: storageBackend }, 'Career Portal API listening')
    if (!config.FIELD_ENCRYPTION_KEY) logger.warn('Using ephemeral field-encryption key; set FIELD_ENCRYPTION_KEY to preserve encrypted values across restarts')
    if (storageBackend === 'local') logger.warn('Using local filesystem storage; configure S3_* for object storage (required in production)')
  })

  const shutdown = (signal: NodeJS.Signals) => {
    logger.info({ signal }, 'Shutting down Career Portal API')
    clearInterval(cleanupTimer)
    server.close((error) => {
      if (error) logger.error({ err: error }, 'HTTP server shutdown failed')
      void pool.end().finally(() => process.exit(error ? 1 : 0))
    })
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
}

start().catch((error) => {
  logger.error({ err: error }, 'Failed to start Career Portal API')
  process.exit(1)
})
