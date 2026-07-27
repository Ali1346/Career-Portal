import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

// RFC 4648 base32 (no padding) + RFC 6238 TOTP (SHA-1, 6 digits, 30s step).
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function generateBase32Secret(bytes = 20): string {
  let bits = ''
  for (const byte of randomBytes(bytes)) bits += byte.toString(2).padStart(8, '0')
  let out = ''
  for (let i = 0; i + 5 <= bits.length; i += 5) out += BASE32[parseInt(bits.slice(i, i + 5), 2)]
  return out
}

function base32Decode(input: string): Buffer {
  const clean = input.replace(/=+$/, '').replace(/\s/g, '').toUpperCase()
  let bits = ''
  for (const char of clean) {
    const value = BASE32.indexOf(char)
    if (value === -1) throw new Error('Invalid base32 character')
    bits += value.toString(2).padStart(5, '0')
  }
  const bytes: number[] = []
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(bytes)
}

function hotp(secret: Buffer, counter: number): string {
  const buffer = Buffer.alloc(8)
  buffer.writeBigUInt64BE(BigInt(counter))
  const digest = createHmac('sha1', secret).update(buffer).digest()
  const offset = digest[digest.length - 1] & 0x0f
  const binary = ((digest[offset] & 0x7f) << 24) | ((digest[offset + 1] & 0xff) << 16)
    | ((digest[offset + 2] & 0xff) << 8) | (digest[offset + 3] & 0xff)
  return (binary % 1_000_000).toString().padStart(6, '0')
}

// Exposed for tests: compute the current code for a secret.
export function totpNow(base32Secret: string, atMs = Date.now()): string {
  return hotp(base32Decode(base32Secret), Math.floor(atMs / 1000 / 30))
}

export function verifyTotp(base32Secret: string, token: string, atMs = Date.now(), window = 1): boolean {
  if (!/^\d{6}$/.test(token)) return false
  const secret = base32Decode(base32Secret)
  const counter = Math.floor(atMs / 1000 / 30)
  const provided = Buffer.from(token)
  for (let drift = -window; drift <= window; drift++) {
    const expected = Buffer.from(hotp(secret, counter + drift))
    if (expected.length === provided.length && timingSafeEqual(expected, provided)) return true
  }
  return false
}

export function totpAuthUri(base32Secret: string, account: string, issuer: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`)
  const params = new URLSearchParams({ secret: base32Secret, issuer, algorithm: 'SHA1', digits: '6', period: '30' })
  return `otpauth://totp/${label}?${params.toString()}`
}

export function generateRecoveryCodes(count = 10): string[] {
  const codes: string[] = []
  for (let i = 0; i < count; i++) {
    const raw = randomBytes(5).toString('hex')
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5)}`)
  }
  return codes
}

// Normalize a recovery code so display formatting (dashes, case, spaces) never affects matching.
export function normalizeRecoveryCode(code: string): string {
  return code.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
}
