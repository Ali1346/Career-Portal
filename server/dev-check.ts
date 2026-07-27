import { existsSync } from 'node:fs'
import pg from 'pg'
import { config, emailConfigured, paypalConfigured, s3Configured, stripeConfigured } from './config.ts'

function dbErrorDetail(error: unknown) {
  if (error instanceof Error && 'code' in error && typeof error.code === 'string') return error.code
  if (error instanceof Error && error.message) return error.message
  return 'connection failed'
}

async function main() {
  const issues: string[] = []
  const warnings: string[] = []

  if (!existsSync('.env')) warnings.push('No .env file found. Copy .env.example to .env for local development.')
  if (!config.FIELD_ENCRYPTION_KEY) warnings.push('FIELD_ENCRYPTION_KEY is not set. Encrypted local data will not survive server restarts.')
  if (!emailConfigured) warnings.push('SENDGRID_API_KEY is not set. Verification and reset links will be logged instead of emailed.')
  if (!paypalConfigured) warnings.push('PayPal sandbox credentials are not complete. PayPal checkout will remain unavailable.')
  if (!stripeConfigured) warnings.push('Stripe credentials are not complete. Card checkout will remain unavailable.')
  if (!s3Configured) warnings.push('S3 credentials are not complete. Development will use local file storage.')

  const pool = new pg.Pool({
    connectionString: config.DATABASE_URL,
    connectionTimeoutMillis: 5_000,
    max: 1,
  })
  try {
    await pool.query('SELECT 1')
  } catch (error) {
    issues.push(`Cannot connect to PostgreSQL at DATABASE_URL. Start docker compose services or update .env. (${dbErrorDetail(error)})`)
  } finally {
    await pool.end().catch(() => undefined)
  }

  for (const warning of warnings) console.warn(`warning: ${warning}`)
  if (issues.length) {
    for (const issue of issues) console.error(`error: ${issue}`)
    process.exit(1)
  }
  console.info('dev check passed: database reachable; optional service warnings are listed above.')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
