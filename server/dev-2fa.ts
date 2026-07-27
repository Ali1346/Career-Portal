// DEV ONLY helper: enable 2FA for an admin and print a live login code on demand.
// Usage: npx tsx server/dev-2fa.ts enable <email>   |   npx tsx server/dev-2fa.ts code <email>
import { query, queryOne, pool } from './db.ts'
import { encryptSensitive, decryptSensitive } from './crypto.ts'
import { generateBase32Secret, totpNow } from './totp.ts'

async function main() {
  const [mode, email] = process.argv.slice(2)
  if (!email || !['enable', 'code'].includes(mode)) {
    console.error('Usage: npx tsx server/dev-2fa.ts enable|code <email>')
    process.exit(1)
  }
  const normalized = email.trim().toLowerCase()
  const admin = await queryOne('SELECT id, totp_secret_enc, totp_enabled FROM admin_users WHERE email=$1', [normalized]) as
    { id: string; totp_secret_enc: string | null; totp_enabled: boolean } | undefined
  if (!admin) { console.error(`No admin found: ${normalized}`); process.exit(1) }

  if (mode === 'enable') {
    const secret = generateBase32Secret()
    await query('UPDATE admin_users SET totp_secret_enc=$1, totp_enabled=true WHERE id=$2', [encryptSensitive(secret), admin.id])
    console.log(`2FA enabled for ${normalized}`)
    console.log(`Authenticator secret (optional, for Google Authenticator): ${secret}`)
    console.log(`Current 6-digit code: ${totpNow(secret)}`)
  } else {
    if (!admin.totp_secret_enc) { console.error('2FA not set up yet. Run "enable" first.'); process.exit(1) }
    console.log(`Current 6-digit code: ${totpNow(decryptSensitive(admin.totp_secret_enc))}`)
  }
  await pool.end()
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exit(1) })
