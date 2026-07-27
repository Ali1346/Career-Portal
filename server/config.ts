import 'dotenv/config'
import { z } from 'zod'

const booleanString = z.enum(['true', 'false']).transform((value) => value === 'true')

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().trim().min(1).default('127.0.0.1'),
  APP_ORIGIN: z.string().url().default('http://localhost:5173'),
  DATABASE_URL: z.string().trim().min(1).default('postgres://portal:portal@localhost:5432/portal'),
  PORTAL_NAME: z.string().trim().min(2).max(80).default('Career Portal'),
  SUPPORT_EMAIL: z.email().default('alzahidjobs3@gmail.com'),
  SUPPORT_WHATSAPP: z.string().trim().regex(/^\+?[0-9]{7,20}$/).default('+996552155394'),
  TRUST_PROXY: booleanString.default(false),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  FIELD_ENCRYPTION_KEY: z.string().optional(),
  RATE_PUBLIC_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_PUBLIC_MAX: z.coerce.number().int().positive().default(120),
  RATE_AUTH_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
  RATE_AUTH_MAX: z.coerce.number().int().positive().default(8),
  RATE_AUTH_ACCOUNT_MAX: z.coerce.number().int().positive().default(5),
  RATE_STATUS_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_STATUS_MAX: z.coerce.number().int().positive().default(12),
  AUTH_BACKOFF_BASE_MS: z.coerce.number().int().positive().default(750),
  AUTH_BACKOFF_MAX_MS: z.coerce.number().int().positive().default(30_000),
  APPLICATION_FEE_USD: z.string().regex(/^\d{1,6}\.\d{2}$/).default('25.00'),
  S3_BUCKET: z.string().trim().min(1).optional(),
  S3_REGION: z.string().trim().min(1).default('us-east-1'),
  S3_ENDPOINT: z.string().url().optional(),
  S3_ACCESS_KEY_ID: z.string().trim().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().trim().min(1).optional(),
  S3_FORCE_PATH_STYLE: booleanString.default(false),
  SENDGRID_API_KEY: z.string().trim().min(1).optional(),
  EMAIL_FROM: z.string().trim().min(3).max(200).default('Career Portal <no-reply@example.org>'),
  EMAIL_VERIFY_TTL_MS: z.coerce.number().int().positive().default(86_400_000),
  CANDIDATE_PASSWORD_RESET_TTL_MS: z.coerce.number().int().positive().default(3_600_000),
  CANDIDATE_SESSION_TTL_MS: z.coerce.number().int().positive().default(28_800_000),
  INVIGILATOR_SESSION_TTL_MS: z.coerce.number().int().positive().default(28_800_000),
  WHATSAPP_ACCESS_TOKEN: z.string().trim().min(1).optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().trim().min(1).optional(),
  WHATSAPP_API_VERSION: z.string().trim().regex(/^v\d+\.\d+$/).default('v21.0'),
  PAYPAL_ENV: z.enum(['sandbox', 'live']).default('sandbox'),
  PAYPAL_CLIENT_ID: z.string().optional(),
  PAYPAL_CLIENT_SECRET: z.string().optional(),
  PAYPAL_WEBHOOK_ID: z.string().optional(),
  STRIPE_SECRET_KEY: z.string().trim().regex(/^(sk|rk)_(test|live)_[A-Za-z0-9]+$/).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().trim().regex(/^whsec_[A-Za-z0-9]+$/).optional(),
  BINANCE_PAY_ENABLED: booleanString.default(false),
  PAYONEER_ENABLED: booleanString.default(false),
})

const result = configSchema.safeParse(process.env)
if (!result.success) {
  throw new Error(`Invalid server configuration: ${z.prettifyError(result.error)}`)
}

if (result.data.NODE_ENV === 'production' && !result.data.FIELD_ENCRYPTION_KEY) {
  throw new Error('FIELD_ENCRYPTION_KEY is required in production')
}

if (result.data.PAYPAL_ENV === 'live' && result.data.NODE_ENV !== 'production') {
  throw new Error('PAYPAL_ENV=live is allowed only with NODE_ENV=production')
}

if (result.data.STRIPE_SECRET_KEY?.includes('_live_') && result.data.NODE_ENV !== 'production') {
  throw new Error('Live Stripe keys are allowed only with NODE_ENV=production')
}

export const config = result.data
export const paypalConfigured = Boolean(
  config.PAYPAL_CLIENT_ID && config.PAYPAL_CLIENT_SECRET && config.PAYPAL_WEBHOOK_ID,
)
export const stripeConfigured = Boolean(
  config.STRIPE_SECRET_KEY && config.STRIPE_WEBHOOK_SECRET,
)
export const s3Configured = Boolean(
  config.S3_BUCKET && config.S3_ACCESS_KEY_ID && config.S3_SECRET_ACCESS_KEY,
)
export const emailConfigured = Boolean(config.SENDGRID_API_KEY)
export const whatsappConfigured = Boolean(config.WHATSAPP_ACCESS_TOKEN && config.WHATSAPP_PHONE_NUMBER_ID)

// Provider integrations are optional until their credentials are supplied. Production keeps
// uploaded files on its persistent mounted volume when S3 is not configured, and messaging
// functions retain their explicit "not configured" behavior when SendGrid is unavailable.
