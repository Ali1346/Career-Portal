import { describe, expect, it } from 'vitest'
import { classifyReferralClaims, resolveClaimStatuses, type ClaimInput } from './referrals.ts'

const claim = (overrides: Partial<ClaimInput>): ClaimInput => ({
  id: 'c1', invigilatorId: 'inv-a', applicationReference: 'APP-2026-ABCDEFGHJK',
  createdAt: new Date('2026-07-01T00:00:00Z'), ...overrides,
})

describe('resolveClaimStatuses', () => {
  it('marks claims for unknown applications as fake', () => {
    const result = resolveClaimStatuses([claim({})], new Map())
    expect(result.get('c1')).toBe('fake')
  })

  it('verifies the claimant matching the candidate-entered code', () => {
    const apps = new Map([['APP-2026-ABCDEFGHJK', { referredById: 'inv-a' }]])
    expect(resolveClaimStatuses([claim({})], apps).get('c1')).toBe('verified')
  })

  it('marks a non-matching claimant as fake when the application names another invigilator', () => {
    const apps = new Map([['APP-2026-ABCDEFGHJK', { referredById: 'inv-b' }]])
    expect(resolveClaimStatuses([claim({})], apps).get('c1')).toBe('fake')
  })

  it('verifies the earliest valid claim and marks later ones duplicate when no code exists', () => {
    const apps = new Map([['APP-2026-ABCDEFGHJK', { referredById: null }]])
    const claims = [
      claim({ id: 'late', invigilatorId: 'inv-b', createdAt: new Date('2026-07-02T00:00:00Z') }),
      claim({ id: 'early', invigilatorId: 'inv-a', createdAt: new Date('2026-07-01T00:00:00Z') }),
    ]
    const result = resolveClaimStatuses(claims, apps)
    expect(result.get('early')).toBe('verified')
    expect(result.get('late')).toBe('duplicate')
  })

  it('breaks created_at ties by id for determinism', () => {
    const apps = new Map([['APP-2026-ABCDEFGHJK', { referredById: null }]])
    const t = new Date('2026-07-01T00:00:00Z')
    const claims = [
      claim({ id: 'b', invigilatorId: 'inv-b', createdAt: t }),
      claim({ id: 'a', invigilatorId: 'inv-a', createdAt: t }),
    ]
    const result = resolveClaimStatuses(claims, apps)
    expect(result.get('a')).toBe('verified')
    expect(result.get('b')).toBe('duplicate')
  })

  it('verifies the matching claimant even when another invigilator claimed first', () => {
    const apps = new Map([['APP-2026-ABCDEFGHJK', { referredById: 'inv-b' }]])
    const claims = [
      claim({ id: 'first', invigilatorId: 'inv-a', createdAt: new Date('2026-07-01T00:00:00Z') }),
      claim({ id: 'second', invigilatorId: 'inv-b', createdAt: new Date('2026-07-02T00:00:00Z') }),
    ]
    const result = resolveClaimStatuses(claims, apps)
    expect(result.get('first')).toBe('fake')
    expect(result.get('second')).toBe('verified')
  })
})

describe('classifyReferralClaims', () => {
  const REF_A = 'APP-2026-ABCDEFGHJK'
  const REF_B = 'APP-2026-KLMNPQRSTU'
  const REF_C = 'APP-2026-VWXYZ23456'

  it('accepts references nobody owns yet', () => {
    const result = classifyReferralClaims([REF_A, REF_B], new Map(), 'inv-a')
    expect(result).toEqual([
      { reference: REF_A, outcome: 'accepted' },
      { reference: REF_B, outcome: 'accepted' },
    ])
  })

  it('marks references this invigilator already owns as already_yours', () => {
    const ownership = new Map([[REF_A, 'inv-a']])
    expect(classifyReferralClaims([REF_A], ownership, 'inv-a')).toEqual([
      { reference: REF_A, outcome: 'already_yours' },
    ])
  })

  it('marks references another invigilator owns as taken_by_other (lock holds)', () => {
    const ownership = new Map([[REF_A, 'inv-b']])
    expect(classifyReferralClaims([REF_A], ownership, 'inv-a')).toEqual([
      { reference: REF_A, outcome: 'taken_by_other' },
    ])
  })

  it('classifies a mixed batch and de-duplicates repeated references', () => {
    const ownership = new Map([[REF_B, 'inv-a'], [REF_C, 'inv-b']])
    const result = classifyReferralClaims([REF_A, REF_A, REF_B, REF_C], ownership, 'inv-a')
    expect(result).toEqual([
      { reference: REF_A, outcome: 'accepted' },
      { reference: REF_B, outcome: 'already_yours' },
      { reference: REF_C, outcome: 'taken_by_other' },
    ])
  })
})
