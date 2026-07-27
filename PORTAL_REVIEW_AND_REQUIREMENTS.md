# Job Application Portal Diagnosis, Security Review, And Required Changes

## 1. Current Workspace Diagnosis

The current workspace does not contain the developed portal source code. The folder contains only this review document and an empty Git repository. Because of that, the following items cannot yet be completed honestly:

- Code-level diagnosis of frontend, backend, database, authentication, and deployment files.
- Build, lint, test, or browser verification.
- Real security testing against routes, APIs, forms, file uploads, sessions, or payment callbacks.
- UI review against the actual implemented pages.
- Confirmation that the requested workflow already exists or is missing in code.

To complete a real technical diagnosis, add the application source files to this folder, including frontend code, backend/API code, database schema/migrations, environment variable examples, payment integration files, deployment config, and any admin panel code.

## 2. Executive Review

The client requirements are valid and should be implemented as a structured application workflow rather than as scattered pages. The portal should have one unified candidate application form, a separate invigilator registration form, secure status lookup using a generated reference number, and payment methods that appear only after the applicant reaches the payment step.

The most important product decision is this: payment must not be treated as a simple frontend field. It must be handled by server-side payment sessions, verified provider callbacks/webhooks, and a trusted payment status table. The candidate should move to the next step only after the backend confirms successful payment from the provider.

## 3. Required Candidate Workflow

The candidate flow should be:

1. Candidate opens the public portal.
2. Candidate selects the job from one shared application form.
3. Candidate enters personal, contact, education, experience, identity document, and upload details.
4. Backend validates and stores the application.
5. Backend generates a unique application reference number.
6. Candidate is shown the reference number and is moved to the payment step when payment is required.
7. Candidate selects an allowed payment provider on the payment step only.
8. Backend creates a provider payment session or payment instruction.
9. Payment provider confirms payment through a secure webhook/callback.
10. Backend marks payment as paid and moves the application to the next stage.
11. Candidate checks status later using the reference number and required verification data.

## 4. Single Candidate Application Form For All Jobs

There should be only one candidate application form for all job types. It should include a job selector rather than separate job-specific forms.

Recommended fields:

- Job selection: job title, department/category, location if applicable.
- Personal details: full legal name, date of birth if required, gender only if legally required, nationality.
- Contact details: email, phone, country, city, address.
- Identity document: issuing country, document type, document number, expiry date if applicable.
- Education: highest qualification, institution, passing year, grade/CGPA if required.
- Experience: current role, years of experience, employer, relevant skills.
- Uploads: resume/CV, photograph if required, identity document copy if required, education documents if required.
- Declarations: truthfulness declaration, privacy consent, terms acceptance.

Job-specific questions should be driven by the selected job, not by separate forms. For example, the backend can load extra questions from a `job_questions` table when a job requires additional information.

## 5. International Identity Document Handling

The portal should not use CNIC as the only identity number. CNIC is Pakistan-specific and should be one option only when the issuing country is Pakistan.

Recommended identity model:

- `identity_issuing_country`
- `identity_document_type`
- `identity_document_number`
- `identity_document_expiry`

Allowed document types:

- Passport
- National identity card
- Residence permit
- Driving license
- Government-issued identity document
- CNIC, only when issuing country is Pakistan

The public status reference number must be separate from the identity document number. Never use passport, CNIC, or national ID numbers as public tracking IDs.

## 6. Candidate Reference Number

Every candidate must receive a generated application/reference number after successful form submission.

Recommended format:

`APP-YYYY-XXXXXXXX`

Example:

`APP-2026-8F4K2Q9Z`

Implementation rules:

- Generate it on the backend only.
- Use a cryptographically strong random value, UUID, ULID, or database sequence plus random suffix.
- Enforce uniqueness in the database.
- Do not expose internal database IDs in URLs or status pages.
- Use the reference number for candidate communication and status lookup.

Suggested database fields:

- `id` internal primary key
- `application_reference` public unique reference
- `job_id`
- `candidate_id`
- `status`
- `payment_status`
- `created_at`
- `updated_at`

## 7. Candidate Status Lookup

The candidate should be able to check status later, but the lookup must not expose other applicants' data.

Recommended lookup inputs:

- Application/reference number.
- Email address or date of birth as a second verification factor.

Security controls:

- Rate limit status lookups.
- Return generic errors, such as "No matching application found."
- Do not reveal whether a reference number exists without matching verification data.
- Show only limited status information to candidates.

Recommended statuses:

- Submitted
- Payment pending
- Payment verified
- Under review
- Shortlisted
- Rejected
- Test/interview scheduled
- Selected
- Closed

## 8. Payment Method Requirements

Payment methods must not be shown on the front page. They should appear only after the candidate submits an application and reaches the payment step, or in a secure candidate dashboard.

Requested payment methods:

- Binance
- PayPal
- Payoneer

Additional international payment methods to consider:

- Debit/credit card processor
- International bank transfer
- Wise Business, if available for the client's country

Important note: Payoneer may not always provide the same direct checkout-style API flow as PayPal or card processors. If a provider cannot support automatic confirmation for the client account, it should be treated as a manual or semi-automatic payment method with admin verification.

## 9. Automatic Payment Processing

The client wants automatic movement to the next step after payment, similar to large public-service portals.

The correct architecture is:

1. Backend creates a pending payment record for the application.
2. Backend redirects the candidate to the provider or shows provider-approved payment instructions.
3. Provider sends a signed webhook/callback to the backend.
4. Backend verifies the signature, amount, currency, reference, and provider transaction ID.
5. Backend updates the payment record from `pending` to `paid`.
6. Backend updates the application from `payment_pending` to the next workflow status.
7. Candidate receives confirmation by page response and email/SMS if enabled.

Never trust frontend payment success messages alone. The backend must verify payment directly with the provider.

Suggested payment statuses:

- Not required
- Pending
- Processing
- Paid
- Failed
- Cancelled
- Refunded
- Manual review

Suggested payment table:

- `id`
- `application_id`
- `provider`
- `provider_payment_id`
- `provider_transaction_id`
- `amount`
- `currency`
- `status`
- `webhook_verified_at`
- `raw_provider_event_id`
- `created_at`
- `updated_at`

## 10. Invigilator Registration Form

Create a separate simple invigilator registration form. It should not be mixed with the candidate application form.

Recommended fields:

- Full name
- Email
- Phone
- Country
- City
- Identity issuing country
- Identity document type
- Identity document number
- Highest qualification
- Relevant experience
- Preferred availability
- Preferred test centers/locations
- Consent checkbox

Recommended invigilator statuses:

- Submitted
- Under review
- Approved
- Rejected
- Suspended

## 11. Professional American Design Direction

The client asked for a professional American design. The portal should feel like a modern US hiring, admissions, or government-service application platform.

Recommended design style:

- Clean white or very light neutral background.
- Strong header with portal name, jobs, application status, invigilator registration, and help/contact.
- Clear form sections with strong labels and concise helper text.
- Accessible spacing, readable typography, and consistent buttons.
- Mobile-first responsive layout.
- Minimal decoration, no flashy colors, no crowded cards, no payment promotion on the home page.
- Trust elements such as privacy notice, secure submission language, and support contact.

Recommended public pages:

- Home/job listing page.
- Unified candidate application form.
- Candidate status lookup page.
- Invigilator registration page.
- Help/contact page.

Recommended protected/admin pages:

- Admin login.
- Application list and review.
- Payment verification dashboard.
- Job management.
- Invigilator review.
- Audit logs.

## 12. Security Threat Review

The portal handles sensitive identity data, documents, applications, and payments. It must be treated as a high-risk public web application.

### SQL Injection

Required controls:

- Use parameterized queries or ORM-safe query builders.
- Never concatenate user input into SQL.
- Validate and normalize all IDs, filters, search terms, and sort fields.

### Cross-Site Scripting

Required controls:

- Escape output by default.
- Avoid unsafe HTML rendering.
- Sanitize any rich text fields.
- Use a strict Content Security Policy.

### Cross-Site Request Forgery

Required controls:

- Use CSRF protection for cookie-authenticated actions.
- Use SameSite secure cookies.
- Require POST/PUT/PATCH/DELETE for state-changing actions.

### Authentication Attacks

Required controls:

- Strong password hashing for admins.
- MFA for admin users.
- Login rate limiting.
- Session expiry and secure logout.
- Account lockout or progressive delay for repeated failed attempts.

### Authorization Bypass

Required controls:

- Role-based access control for admin, reviewer, payment staff, candidate, and invigilator roles.
- Server-side permission checks on every protected route.
- No admin data in public frontend bundles.

### Insecure Direct Object References

Required controls:

- Do not expose internal numeric IDs for applications, payments, or documents.
- Validate ownership or role permission on every record access.
- Candidate status lookup must require reference plus verification data.

### File Upload Attacks

Required controls:

- Restrict file types and sizes.
- Validate MIME type and file extension.
- Rename uploaded files server-side.
- Store uploads outside executable paths.
- Scan files for malware when possible.
- Serve files through authenticated, permission-checked routes.

### Payment Fraud And Spoofing

Required controls:

- Verify provider webhook signatures.
- Verify amount, currency, payment reference, and transaction ID.
- Make webhook processing idempotent.
- Do not mark applications paid from frontend redirects alone.
- Keep provider API keys and webhook secrets only on the backend.

### Sensitive Data Privacy

Required controls:

- Minimize identity data collection.
- Encrypt sensitive fields at rest where possible.
- Use HTTPS only.
- Restrict admin access by role.
- Log access to sensitive records.
- Define a data retention policy.

### Secrets Exposure

Required controls:

- No secrets in frontend code.
- No secrets committed to Git.
- Use environment variables or a secret manager.
- Rotate any exposed key immediately.

### Abuse Protection

Required controls:

- Rate limit public forms.
- Use CAPTCHA or equivalent bot protection where abuse risk is high.
- Validate all inputs server-side.
- Add spam protection for invigilator and candidate forms.

### Security Headers

Recommended headers:

- Content-Security-Policy
- Strict-Transport-Security
- X-Content-Type-Options
- Referrer-Policy
- frame-ancestors through CSP
- Permissions-Policy

## 13. Priority Implementation Plan

Priority 1:

- Add the actual source code to the workspace.
- Confirm framework, database, authentication model, deployment target, and current payment provider state.
- Remove payment method/details from the front page.
- Build one unified candidate application form.
- Generate application reference numbers server-side.

Priority 2:

- Add international identity document fields.
- Add candidate status lookup.
- Add invigilator registration form.
- Add admin review screens for applications and invigilators.

Priority 3:

- Add payment provider integration.
- Add payment webhook verification.
- Auto-advance application workflow after verified payment.
- Add payment audit logs and reconciliation.

Priority 4:

- Harden security controls.
- Add automated tests.
- Run full code-level security review.
- Run browser QA on desktop and mobile.

## 14. Minimum Acceptance Tests

Before delivery, verify:

- Candidate can apply to any job using one shared form.
- Job-specific questions appear only when needed.
- Candidate receives a unique application/reference number.
- Application reference does not expose the database ID.
- Candidate can check status using reference number plus verification data.
- Candidate cannot access another candidate's data.
- Payment methods are not visible on the public front page.
- Payment methods appear only at the payment step or in protected pages.
- Payment success advances the application only after backend provider verification.
- Failed, cancelled, duplicate, and replayed payment events do not advance the application incorrectly.
- Invigilator registration submits successfully.
- CNIC is not the only identity option.
- Passport, national ID, residence permit, driving license, and other government ID options are supported.
- Uploaded files are type-checked, size-limited, renamed, and access-controlled.
- Admin pages require authentication and authorization.
- Public forms and status lookups are rate-limited.
- Mobile and desktop layouts are readable, accessible, and professional.

## 15. Information Needed For Final Code-Level Diagnosis

Provide or add these files to the workspace:

- Frontend source code.
- Backend/API source code.
- Database schema or migrations.
- Authentication/session implementation.
- Payment integration code.
- File upload implementation.
- Admin panel implementation.
- Environment variable example file without real secrets.
- Deployment config.
- Test files, if any.

Once those are available, a real diagnosis can cover exact bugs, vulnerable files/lines, missing validation, broken workflows, design issues, and concrete code fixes.
