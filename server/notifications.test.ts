import { describe, expect, it } from 'vitest'
import { buildMessage } from './notifications.ts'

const applicant = { reference: 'APP-2026-ABCDEFGHJK', jobTitle: 'Digital Services Analyst' }

describe('notification messages', () => {
  it('confirms submission with payment', () => {
    const m = buildMessage('submitted', applicant)
    expect(m.subject).toContain('APP-2026-ABCDEFGHJK')
    expect(m.text).toContain('payment is confirmed')
    expect(m.text).toContain('Digital Services Analyst')
  })

  it('congratulates on acceptance and names the role', () => {
    const m = buildMessage('accepted', applicant)
    expect(m.text).toContain('accepted')
    expect(m.text).toContain('Digital Services Analyst')
  })

  it('includes the admin reason on rejection', () => {
    const m = buildMessage('rejected', applicant, 'Incomplete identity documents')
    expect(m.text).toContain('not successful')
    expect(m.text).toContain('Incomplete identity documents')
  })

  it('omits the reason line when none is given', () => {
    const m = buildMessage('rejected', applicant)
    expect(m.text).not.toContain('Reason:')
  })
})
