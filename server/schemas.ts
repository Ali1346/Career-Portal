import { z } from 'zod'

const shortText = z.string().trim().min(1).max(120)
const phone = z.string().trim().regex(/^\+?[0-9()\-\s]{7,24}$/)
const countryCode = z.string().trim().regex(/^[A-Z]{2}$/)

export const applicationSchema = z.strictObject({
  jobId: z.string().trim().min(3).max(80),
  fullName: shortText,
  email: z.email().max(254).transform((v) => v.toLowerCase()),
  phone,
  whatsappPrimary: phone,
  whatsappSecondary: z.union([phone, z.literal('')]).optional(),
  nationality: shortText,
  country: countryCode,
  city: shortText,
  identityIssuingCountry: countryCode,
  identityDocumentType: z.enum(['passport', 'national_id', 'residence_permit', 'driving_license', 'government_id', 'cnic']),
  identityDocumentNumber: z.string().trim().min(4).max(64).regex(/^[\p{L}\p{N} ./-]+$/u),
  highestQualification: shortText,
  institution: shortText,
  yearsExperience: z.coerce.number().int().min(0).max(70),
  skills: z.string().trim().max(500).optional(),
  referredBy: z.union([z.string().trim().regex(/^INV-\d{4}-[A-Z2-9]{10}$/), z.literal('')]).optional(),
  publicOutcomeConsent: z.boolean().optional().default(false),
  customAnswers: z.record(z.string().max(80), z.union([z.string().max(1000), z.number(), z.boolean()])).optional(),
  declarationAccepted: z.literal(true),
  privacyAccepted: z.literal(true),
}).superRefine((value, context) => {
  if (value.identityDocumentType === 'cnic' && value.identityIssuingCountry !== 'PK') {
    context.addIssue({ code: 'custom', path: ['identityDocumentType'], message: 'CNIC is available only for Pakistan-issued documents' })
  }
})

export const invigilatorSchema = z.strictObject({
  fullName: shortText,
  email: z.email().max(254).transform((v) => v.toLowerCase()),
  phone,
  country: countryCode,
  city: shortText,
  qualification: shortText,
  experience: z.string().trim().min(10).max(800),
  availability: z.string().trim().min(3).max(160),
  password: z.string().min(12).max(256),
  consentAccepted: z.literal(true),
})

export const invigilatorPayoutSchema = z.strictObject({
  paymentMethod: z.enum(['bank', 'payoneer', 'wise', 'other']),
  accountHolder: shortText,
  accountNumber: z.string().trim().min(4).max(64).regex(/^[\p{L}\p{N} ./-]+$/u),
})

export const invigilatorLoginSchema = z.strictObject({
  email: z.email().max(254).transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(256),
})

export const invigilatorReferralSchema = z.strictObject({
  applicationReferences: z.array(z.string().trim().regex(/^APP-\d{4}-[A-Z2-9]{10}$/)).min(1).max(50),
})

export const statusSchema = z.strictObject({
  reference: z.string().trim().regex(/^APP-\d{4}-[A-Z2-9]{10}$/),
  email: z.email().max(254).transform((v) => v.toLowerCase()),
})

export const paymentCreateSchema = z.strictObject({
  applicationReference: z.string().trim().regex(/^APP-\d{4}-[A-Z2-9]{10}$/),
  email: z.email().max(254).transform((v) => v.toLowerCase()),
  provider: z.enum(['paypal', 'stripe', 'binance_pay', 'payoneer']),
})

export const paymentCaptureSchema = z.strictObject({
  orderId: z.string().trim().min(8).max(64),
})

export const stripeConfirmSchema = z.strictObject({
  sessionId: z.string().trim().regex(/^cs_(test_|live_)?[A-Za-z0-9]{10,240}$/),
})

export const loginSchema = z.strictObject({
  email: z.email().max(254).transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(256),
  totp: z.string().trim().regex(/^\d{6}$/).optional(),
  recoveryCode: z.string().trim().min(6).max(40).optional(),
})

export const totpEnableSchema = z.strictObject({
  code: z.string().trim().regex(/^\d{6}$/),
  recoveryEmail: z.email().max(254).transform((v) => v.toLowerCase()).optional(),
})

export const changePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(12).max(256),
})

export const candidateRegisterSchema = z.strictObject({
  fullName: shortText,
  email: z.email().max(254).transform((v) => v.toLowerCase()),
  phone,
  city: shortText,
  country: countryCode,
  whatsapp: phone,
  password: z.string().min(12).max(256),
  referredBy: z.union([z.string().trim().toUpperCase().pipe(z.string().regex(/^INV-\d{4}-[A-Z2-9]{10}$/)), z.literal('')]).optional(),
})

export const candidateVerifyCodeSchema = z.strictObject({
  email: z.email().max(254).transform((v) => v.toLowerCase()),
  code: z.string().trim().regex(/^\d{6}$/),
})

export const candidateLoginSchema = z.strictObject({
  email: z.email().max(254).transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(256),
})

export const candidatePasswordResetRequestSchema = z.strictObject({
  email: z.email().max(254).transform((v) => v.toLowerCase()),
})

export const candidatePasswordResetSchema = z.strictObject({
  token: z.string().trim().regex(/^[A-Za-z0-9_-]{32,128}$/),
  password: z.string().min(12).max(256),
})

export const verifyEmailSchema = z.strictObject({
  token: z.string().trim().regex(/^[A-Za-z0-9_-]{32,128}$/),
})

export const assessmentAttemptSchema = z.strictObject({
  answers: z.record(z.string().uuid(), z.coerce.number().int().min(-1).max(10)),
})

const longText = z.string().trim().min(1).max(4000)
const applicationReference = z.string().trim().regex(/^APP-\d{4}-[A-Z2-9]{10}$/)
const complaintReference = z.string().trim().regex(/^CMP-\d{4}-[A-Z2-9]{10}$/)

export const complaintCreateSchema = z.strictObject({
  name: shortText,
  email: z.email().max(254).transform((value) => value.toLowerCase()),
  whatsapp: z.union([phone, z.literal('')]).optional(),
  applicationReference: z.union([applicationReference, z.literal('')]).optional(),
  category: z.enum(['application', 'payment', 'online_test', 'account_access', 'invigilator_referral', 'website_problem', 'other']),
  preferredReply: z.enum(['email', 'whatsapp', 'either']),
  message: z.string().trim().min(20).max(4000),
  consentAccepted: z.literal(true),
}).superRefine((value, context) => {
  if (value.preferredReply === 'whatsapp' && !value.whatsapp) {
    context.addIssue({ code: 'custom', path: ['whatsapp'], message: 'WhatsApp number is required for a WhatsApp reply' })
  }
})

export const complaintStatusSchema = z.strictObject({
  reference: complaintReference,
  email: z.email().max(254).transform((value) => value.toLowerCase()),
})

export const complaintUpdateSchema = z.strictObject({
  status: z.enum(['new', 'in_review', 'resolved', 'closed']).optional(),
  adminResponse: z.string().trim().max(2000).optional(),
}).refine((value) => value.status !== undefined || value.adminResponse !== undefined, {
  message: 'Provide a status or response',
})

export const jobCreateSchema = z.strictObject({
  title: shortText,
  department: shortText,
  location: shortText,
  employmentType: shortText,
  description: longText,
  active: z.boolean().optional(),
})

export const jobUpdateSchema = jobCreateSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  { message: 'Provide at least one field to update' },
)

export const applicationFilterSchema = z.strictObject({
  job: z.string().trim().min(1).max(80).optional(),
  status: z.enum(['payment_pending', 'submitted', 'under_review', 'accepted', 'rejected']).optional(),
  q: z.string().trim().max(80).optional(),
})

export const rejectSchema = z.strictObject({
  reason: z.string().trim().min(3).max(500),
})

export const announcementSchema = z.strictObject({
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(1000),
  linkUrl: z.union([z.string().trim().url().max(500), z.literal('')]).optional(),
  enabled: z.boolean().optional(),
  startsAt: z.union([z.string().datetime(), z.literal('')]).optional(),
  endsAt: z.union([z.string().datetime(), z.literal('')]).optional(),
})

export const paymentConfigSchema = z.strictObject({
  fee: z.strictObject({
    amount: z.string().regex(/^\d{1,6}\.\d{2}$/),
    currency: z.string().trim().regex(/^[A-Z]{3}$/),
  }).optional(),
  providers: z.array(z.strictObject({
    provider: z.enum(['stripe', 'paypal', 'binance_pay', 'payoneer']),
    enabled: z.boolean(),
    mode: z.string().trim().min(1).max(40).optional(),
    accountRef: z.string().trim().max(200).optional(),
  })).max(10).optional(),
})

export const jobQuestionSchema = z.strictObject({
  label: z.string().trim().min(1).max(160),
  fieldType: z.enum(['text', 'number', 'select', 'checkbox']),
  options: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  required: z.boolean().optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).optional(),
}).superRefine((value, context) => {
  if (value.fieldType === 'select' && (!value.options || value.options.length < 2)) {
    context.addIssue({ code: 'custom', path: ['options'], message: 'Select questions need at least two options' })
  }
})

export const messagingConfigSchema = z.strictObject({
  channel: z.enum(['whatsapp', 'email']),
  purpose: z.string().trim().min(1).max(60),
  value: z.string().trim().min(1).max(254),
  active: z.boolean().optional(),
})
