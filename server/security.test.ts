import { describe, expect, it } from 'vitest'
import { applicationSchema, candidatePasswordResetRequestSchema, candidatePasswordResetSchema, complaintCreateSchema, complaintStatusSchema, paymentCreateSchema, statusSchema } from './schemas.ts'
import { decryptSensitive, encryptSensitive, hashPassword, verifyPassword } from './crypto.ts'

const validApplication = {
  jobId: 'job-program-operations', fullName: 'Alex Morgan', email: 'alex@example.com', phone: '+1 202 555 0184',
  whatsappPrimary: '+1 202 555 0184',
  nationality: 'Canadian', country: 'CA', city: 'Toronto', identityIssuingCountry: 'CA',
  identityDocumentType: 'passport', identityDocumentNumber: 'AB123456', highestQualification: 'BSc',
  institution: 'Example University', yearsExperience: 5, declarationAccepted: true, privacyAccepted: true,
}

describe('strict input schemas', () => {
  it('accepts valid international application data', () => {
    expect(applicationSchema.safeParse(validApplication).success).toBe(true)
  })

  it('rejects unknown fields and Pakistan-only CNIC misuse', () => {
    expect(applicationSchema.safeParse({ ...validApplication, admin: true }).success).toBe(false)
    expect(applicationSchema.safeParse({ ...validApplication, identityDocumentType: 'cnic' }).success).toBe(false)
  })

  it('rejects enumerable or malformed status references', () => {
    expect(statusSchema.safeParse({ reference: '1', email: 'alex@example.com' }).success).toBe(false)
  })

  it('allows only named payment providers', () => {
    const base = { applicationReference: 'APP-2026-ABCDEFGHJK', email: 'alex@example.com' }
    expect(paymentCreateSchema.safeParse({ ...base, provider: 'paypal' }).success).toBe(true)
    expect(paymentCreateSchema.safeParse({ ...base, provider: 'bank_details' }).success).toBe(false)
  })

  it('validates candidate password reset inputs', () => {
    expect(candidatePasswordResetRequestSchema.safeParse({ email: 'ALEX@EXAMPLE.COM' }).success).toBe(true)
    expect(candidatePasswordResetSchema.safeParse({ token: 'a'.repeat(43), password: 'new secure password' }).success).toBe(true)
    expect(candidatePasswordResetSchema.safeParse({ token: '../bad', password: 'short' }).success).toBe(false)
  })

  it('validates private complaint creation and status lookup', () => {
    const validComplaint = {
      name: 'Alex Morgan', email: 'alex@example.com', whatsapp: '',
      applicationReference: 'APP-2026-ABCDEFGHJK', category: 'payment',
      preferredReply: 'email', message: 'My confirmed payment is not visible in my application status.',
      consentAccepted: true,
    }
    expect(complaintCreateSchema.safeParse(validComplaint).success).toBe(true)
    expect(complaintCreateSchema.safeParse({ ...validComplaint, preferredReply: 'whatsapp' }).success).toBe(false)
    expect(complaintCreateSchema.safeParse({ ...validComplaint, role: 'admin' }).success).toBe(false)
    expect(complaintStatusSchema.safeParse({ reference: 'CMP-2026-ABCDEFGHJK', email: 'alex@example.com' }).success).toBe(true)
  })
})

describe('credential and identity protection', () => {
  it('encrypts sensitive fields with authenticated encryption', () => {
    const encrypted = encryptSensitive('P1234567')
    expect(encrypted).not.toContain('P1234567')
    expect(decryptSensitive(encrypted)).toBe('P1234567')
  })

  it('stores a password verifier rather than plaintext', async () => {
    const encoded = await hashPassword('correct horse battery staple')
    expect(encoded).not.toContain('correct horse battery staple')
    expect(await verifyPassword('correct horse battery staple', encoded)).toBe(true)
    expect(await verifyPassword('wrong password', encoded)).toBe(false)
  })
})
