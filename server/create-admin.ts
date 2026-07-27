import { randomUUID } from 'node:crypto'
import { query, queryOne, initDb, pool } from './db.ts'
import { hashPassword } from './crypto.ts'

// Usage: npm run admin:create -- <email> <password> [role]
// role defaults to 'admin'. Intended for dev/staging bootstrap and initial production setup.
// Never bakes a credential into source; the operator supplies it at run time.
async function main() {
  const [email, password, role = 'admin'] = process.argv.slice(2)
  if (!email || !password) {
    console.error('Usage: npm run admin:create -- <email> <password> [admin|reviewer|payment_staff]')
    process.exit(1)
  }
  if (!['admin', 'reviewer', 'payment_staff'].includes(role)) {
    console.error(`Invalid role "${role}". Use admin, reviewer, or payment_staff.`)
    process.exit(1)
  }
  if (password.length < 12) {
    console.error('Password must be at least 12 characters.')
    process.exit(1)
  }
  await initDb()
  const normalized = email.trim().toLowerCase()
  const passwordHash = await hashPassword(password)
  const existing = await queryOne('SELECT id FROM admin_users WHERE email=$1', [normalized]) as { id: string } | undefined
  if (existing) {
    await query('UPDATE admin_users SET password_hash=$1, role=$2, active=true WHERE id=$3', [passwordHash, role, existing.id])
    console.log(`Updated admin ${normalized} (role=${role}).`)
  } else {
    await query('INSERT INTO admin_users (id,email,password_hash,role) VALUES ($1,$2,$3,$4)', [randomUUID(), normalized, passwordHash, role])
    console.log(`Created admin ${normalized} (role=${role}).`)
  }
  await pool.end()
}

main().catch((error) => { console.error('Failed to create admin:', error instanceof Error ? error.message : error); process.exit(1) })
