import { describe, expect, it } from 'vitest'
import { generateBase32Secret, generateRecoveryCodes, normalizeRecoveryCode, totpAuthUri, totpNow, verifyTotp } from './totp.ts'

describe('TOTP (RFC 6238)', () => {
  it('accepts a freshly computed code and rejects a wrong one', () => {
    const secret = generateBase32Secret()
    const now = 1_700_000_000_000
    const code = totpNow(secret, now)
    expect(verifyTotp(secret, code, now)).toBe(true)
    expect(verifyTotp(secret, code === '000000' ? '111111' : '000000', now)).toBe(false)
  })

  it('accepts codes within the +/-1 step window but not far outside', () => {
    const secret = generateBase32Secret()
    const now = 1_700_000_000_000
    const previousStep = totpNow(secret, now - 30_000)
    const farAway = totpNow(secret, now - 300_000)
    expect(verifyTotp(secret, previousStep, now)).toBe(true)
    expect(verifyTotp(secret, farAway, now)).toBe(false)
  })

  it('rejects non-numeric or wrong-length tokens', () => {
    const secret = generateBase32Secret()
    for (const bad of ['', 'abcdef', '12345', '1234567']) expect(verifyTotp(secret, bad)).toBe(false)
  })

  it('produces a scannable otpauth URI', () => {
    const uri = totpAuthUri('JBSWY3DPEHPK3PXP', 'admin@example.com', 'Career Portal')
    expect(uri.startsWith('otpauth://totp/')).toBe(true)
    expect(uri).toContain('secret=JBSWY3DPEHPK3PXP')
    expect(uri).toContain('issuer=Career+Portal')
  })
})

describe('recovery codes', () => {
  it('generates distinct codes that normalize for storage', () => {
    const codes = generateRecoveryCodes(10)
    expect(new Set(codes).size).toBe(10)
    expect(normalizeRecoveryCode('AB12C-D34E5')).toBe('ab12cd34e5')
    expect(normalizeRecoveryCode(' ab12c d34e5 ')).toBe('ab12cd34e5')
  })
})
