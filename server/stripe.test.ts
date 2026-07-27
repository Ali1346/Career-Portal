import { describe, expect, it } from 'vitest'
import { createHmac } from 'node:crypto'
import { fromMinorUnits, toMinorUnits, verifyStripeSignature } from './stripe.ts'

const secret = 'whsec_testsecret'

function sign(payload: Buffer, timestampSeconds: number, signingSecret = secret) {
  const signature = createHmac('sha256', signingSecret).update(`${timestampSeconds}.`).update(payload).digest('hex')
  return `t=${timestampSeconds},v1=${signature}`
}

describe('verifyStripeSignature', () => {
  const payload = Buffer.from('{"id":"evt_1","type":"checkout.session.completed"}')
  const nowMs = 1_700_000_000_000
  const nowSeconds = nowMs / 1000

  it('accepts a valid signature within tolerance', () => {
    expect(verifyStripeSignature(sign(payload, nowSeconds), payload, secret, 300, nowMs)).toBe(true)
  })

  it('accepts when one of several v1 signatures matches', () => {
    const header = `t=${nowSeconds},v1=${'0'.repeat(64)},${sign(payload, nowSeconds).split(',')[1]}`
    expect(verifyStripeSignature(header, payload, secret, 300, nowMs)).toBe(true)
  })

  it('rejects a signature computed with a different secret', () => {
    expect(verifyStripeSignature(sign(payload, nowSeconds, 'whsec_wrong'), payload, secret, 300, nowMs)).toBe(false)
  })

  it('rejects a tampered payload', () => {
    const tampered = Buffer.from('{"id":"evt_1","type":"checkout.session.expired"}')
    expect(verifyStripeSignature(sign(payload, nowSeconds), tampered, secret, 300, nowMs)).toBe(false)
  })

  it('rejects a stale timestamp (replay window)', () => {
    const stale = nowSeconds - 301
    expect(verifyStripeSignature(sign(payload, stale), payload, secret, 300, nowMs)).toBe(false)
  })

  it('rejects a missing or malformed header', () => {
    expect(verifyStripeSignature(undefined, payload, secret, 300, nowMs)).toBe(false)
    expect(verifyStripeSignature('nonsense', payload, secret, 300, nowMs)).toBe(false)
    expect(verifyStripeSignature(`t=${nowSeconds}`, payload, secret, 300, nowMs)).toBe(false)
    expect(verifyStripeSignature('t=abc,v1=deadbeef', payload, secret, 300, nowMs)).toBe(false)
  })
})

describe('minor unit conversion', () => {
  it('converts two-decimal currencies both ways', () => {
    expect(toMinorUnits('25.00', 'USD')).toBe(2500)
    expect(toMinorUnits('0.99', 'EUR')).toBe(99)
    expect(fromMinorUnits(2500, 'USD')).toBe('25.00')
    expect(fromMinorUnits(99, 'EUR')).toBe('0.99')
    expect(fromMinorUnits(100005, 'USD')).toBe('1000.05')
  })

  it('handles zero-decimal currencies', () => {
    expect(toMinorUnits('500.00', 'JPY')).toBe(500)
    expect(fromMinorUnits(500, 'JPY')).toBe('500.00')
  })

  it('rejects fractional zero-decimal amounts and bad formats', () => {
    expect(() => toMinorUnits('500.50', 'JPY')).toThrow()
    expect(() => toMinorUnits('25', 'USD')).toThrow()
    expect(() => toMinorUnits('25.0', 'USD')).toThrow()
    expect(() => fromMinorUnits(25.5, 'USD')).toThrow()
    expect(() => fromMinorUnits(-1, 'USD')).toThrow()
  })

  it('round-trips the stored fee format', () => {
    for (const amount of ['25.00', '1.05', '999999.99']) {
      expect(fromMinorUnits(toMinorUnits(amount, 'USD'), 'USD')).toBe(amount)
    }
  })
})
