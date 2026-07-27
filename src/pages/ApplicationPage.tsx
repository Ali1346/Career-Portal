import { useEffect, useState, type FormEvent } from 'react'
import { CheckCircle2, LockKeyhole, UploadCloud, UsersRound } from 'lucide-react'
import { ApiError, api, type Job } from '../lib/api'
import { pathFor, selectedJobFromLocation } from '../lib/navigation'
import { countries } from '../lib/countries'

type Question = { id: string; label: string; fieldType: 'text' | 'number' | 'select' | 'checkbox'; options: string[] | null; required: boolean }

function firstFieldError(fields?: Record<string, string[]>) {
  if (!fields) return ''
  const [field, messages] = Object.entries(fields).find(([, value]) => value.length) ?? []
  return field && messages?.[0] ? `${field}: ${messages[0]}` : ''
}

export function ApplicationPage({ email }: { email: string }) {
  const [jobs, setJobs] = useState<Job[]>([])
  const [jobId, setJobId] = useState(selectedJobFromLocation)
  const [questions, setQuestions] = useState<Question[]>([])
  const [busy, setBusy] = useState(false)
  const [loadingJobs, setLoadingJobs] = useState(true)
  const [jobsError, setJobsError] = useState('')
  const [questionError, setQuestionError] = useState('')
  const [error, setError] = useState('')
  const [fieldError, setFieldError] = useState('')
  const [reference, setReference] = useState('')

  useEffect(() => {
    let active = true
    setLoadingJobs(true)
    setJobsError('')
    void api<{ jobs: Job[] }>('/api/jobs')
      .then((data) => { if (active) setJobs(data.jobs) })
      .catch((caught: Error) => { if (active) setJobsError(caught.message || 'Unable to load open roles.') })
      .finally(() => { if (active) setLoadingJobs(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!jobId) { setQuestions([]); setQuestionError(''); return }
    let active = true
    setQuestionError('')
    void api<{ questions: Question[] }>(`/api/jobs/${jobId}/questions`)
      .then((d) => { if (active) setQuestions(d.questions) })
      .catch((caught: Error) => { if (active) { setQuestions([]); setQuestionError(caught.message || 'Unable to load role questions.') } })
    return () => { active = false }
  }, [jobId])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setFieldError(''); setBusy(true)
    const form = event.currentTarget
    const data = new FormData(form)
    const payload: Record<string, unknown> = {}
    const customAnswers: Record<string, string | boolean> = {}
    for (const [key, value] of data.entries()) {
      if (value instanceof File) continue
      if (key.startsWith('q_')) { customAnswers[key.slice(2)] = value as string; continue }
      payload[key] = value
    }
    payload.yearsExperience = Number(payload.yearsExperience)
    payload.declarationAccepted = data.get('declarationAccepted') === 'on'
    payload.privacyAccepted = data.get('privacyAccepted') === 'on'
    payload.publicOutcomeConsent = data.get('publicOutcomeConsent') === 'on'
    if (payload.referredBy) payload.referredBy = String(payload.referredBy).trim().toUpperCase()
    else delete payload.referredBy
    for (const question of questions) if (question.fieldType === 'checkbox') customAnswers[question.id] = data.get(`q_${question.id}`) === 'on'
    if (Object.keys(customAnswers).length) payload.customAnswers = customAnswers

    const body = new FormData()
    body.append('payload', JSON.stringify(payload))
    for (const field of ['resume', 'identityDocument', 'identityDocumentBack', 'profilePicture', 'otherDocument']) {
      const file = data.get(field)
      if (file instanceof File && file.size) body.append(field, file)
    }
    try {
      const result = await api<{ reference: string }>('/api/applications', { method: 'POST', body })
      setReference(result.reference)
      sessionStorage.setItem('portal.pending', JSON.stringify({ reference: result.reference, email }))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to submit application.')
      if (caught instanceof ApiError) setFieldError(firstFieldError(caught.fields))
    } finally { setBusy(false) }
  }

  const selectedJob = jobs.find((job) => job.id === jobId)

  if (reference) return (
    <section className="form-page"><div className="container form-shell success-panel">
      <CheckCircle2 size={52} /><h1>Application saved — payment required</h1>
      <p>Your private application number is:</p><strong className="reference-number">{reference}</strong>
      <p>Save this number. Your application is not submitted for review until payment is verified.</p>
      <a className="button" href={pathFor('payment')}>Verify payment and submit</a>
    </div></section>
  )

  return (
    <section className="form-page application-workspace" id="apply">
      <div className="container workspace-heading"><div><span>Candidate application</span><h1>{selectedJob ? `Apply for ${selectedJob.title}` : 'Start your application'}</h1></div><p><CheckCircle2 size={16} /> Secure form <span>•</span> Saved as you complete it</p></div>
      <div className="container form-layout">
      <aside className="form-intro application-sidebar">
        <ol className="application-steps"><li className="active"><span>1</span><strong>Role selection</strong></li><li><span>2</span><strong>Personal details</strong></li><li><span>3</span><strong>Experience</strong></li><li><span>4</span><strong>Documents &amp; referral</strong></li><li><span>5</span><strong>Review</strong></li></ol>
        <div className="application-summary"><small>Application summary</small><strong>{selectedJob?.title || 'Select an open role'}</strong>{selectedJob && <><span>{selectedJob.department}</span><span>{selectedJob.location} • {selectedJob.employmentType}</span></>}</div>
        <div className="security-note"><LockKeyhole /><div><strong>Your data is protected</strong><p>Identity numbers are encrypted before storage. Payment details are never requested here.</p></div></div>
      </aside>
      <form className="application-form" onSubmit={submit} noValidate>
        <fieldset><legend>Role selection</legend><label className="field field--full">Position<select name="jobId" value={jobId} onChange={(e) => setJobId(e.target.value)} required disabled={loadingJobs || Boolean(jobsError)}><option value="">{loadingJobs ? 'Loading open roles...' : 'Select an open role'}</option>{jobs.map((job) => <option key={job.id} value={job.id}>{job.title} - {job.location}</option>)}</select></label>{jobsError && <div className="form-error" role="alert">Unable to load open roles. Confirm the API is running, then refresh this page.</div>}{questionError && <div className="form-error" role="alert">{questionError}</div>}</fieldset>
        <fieldset><legend>Personal and contact details</legend><div className="field-grid">
          <label className="field">Full legal name<input name="fullName" autoComplete="name" maxLength={120} required /></label>
          <label className="field">Email address<input name="email" type="email" value={email} readOnly aria-readonly="true" /></label>
          <label className="field">Phone number<input name="phone" type="tel" autoComplete="tel" placeholder="+1 202 555 0184" maxLength={24} required /></label>
          <label className="field">WhatsApp number 1<input name="whatsappPrimary" type="tel" placeholder="+1 202 555 0184" maxLength={24} required /></label>
          <label className="field">WhatsApp number 2 (optional)<input name="whatsappSecondary" type="tel" maxLength={24} /></label>
          <label className="field">Nationality<input name="nationality" maxLength={120} required /></label>
          <label className="field">Country<select name="country" defaultValue="" required><option value="">Select country</option>{countries.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>
          <label className="field">City<input name="city" autoComplete="address-level2" maxLength={120} required /></label>
        </div></fieldset>
        <fieldset><legend>International identity document</legend><p className="fieldset-note">Use a passport, national ID, residence permit, driving license, or another government-issued document. CNIC appears only for Pakistan-issued documents.</p><div className="field-grid">
          <label className="field">Issuing country<select name="identityIssuingCountry" defaultValue="" required><option value="">Select country</option>{countries.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>
          <label className="field">Document type<select name="identityDocumentType" defaultValue="" required><option value="">Select document</option><option value="passport">Passport</option><option value="national_id">National identity card</option><option value="residence_permit">Residence permit</option><option value="driving_license">Driving license</option><option value="government_id">Government-issued ID</option><option value="cnic">CNIC (Pakistan only)</option></select></label>
          <label className="field field--full">Document number<input name="identityDocumentNumber" maxLength={64} autoComplete="off" required /></label>
        </div></fieldset>
        <fieldset><legend>Education and experience</legend><div className="field-grid">
          <label className="field">Highest qualification<input name="highestQualification" maxLength={120} required /></label>
          <label className="field">Institution<input name="institution" maxLength={120} required /></label>
          <label className="field">Years of experience<input name="yearsExperience" type="number" min="0" max="70" required /></label>
          <label className="field field--full">Skills (optional)<input name="skills" maxLength={500} placeholder="e.g. Graphic Design, Data Entry, Translation" /></label>
        </div></fieldset>
        <fieldset className="invigilator-fieldset"><legend><UsersRound size={18} /> Invigilator ID (Optional)</legend>
          <p className="fieldset-note">If an invigilator referred you, enter their Invigilator ID below. This is <strong>optional</strong> — you can apply without it. An application can be linked to only one invigilator.</p>
          <label className="field field--full">Invigilator ID (optional)<input name="referredBy" pattern="INV-\d{4}-[A-Za-z2-9]{10}" autoComplete="off" placeholder="INV-2026-XXXXXXXXXX" /></label>
        </fieldset>
        {questions.length > 0 && (
          <fieldset><legend>Additional questions for this role</legend><div className="field-grid">
            {questions.map((question) => (
              <label className={question.fieldType === 'checkbox' ? 'field field--full consent-inline' : 'field'} key={question.id}>
                {question.fieldType === 'checkbox' ? <><input name={`q_${question.id}`} type="checkbox" /> {question.label}</> : <>{question.label}{question.required ? ' *' : ''}
                  {question.fieldType === 'select'
                    ? <select name={`q_${question.id}`} defaultValue="" required={question.required}><option value="">Select</option>{question.options?.map((o) => <option key={o} value={o}>{o}</option>)}</select>
                    : <input name={`q_${question.id}`} type={question.fieldType === 'number' ? 'number' : 'text'} maxLength={1000} required={question.required} />}
                </>}
              </label>
            ))}
          </div></fieldset>
        )}
        <fieldset><legend>Documents</legend><div className="field-grid">
          <label className="upload-field"><UploadCloud /><span><strong>Resume / CV</strong><small>PDF only, maximum 5 MB</small></span><input name="resume" type="file" accept="application/pdf,.pdf" required /></label>
          <label className="upload-field"><UploadCloud /><span><strong>Identity document (front)</strong><small>PDF, JPG, or PNG; maximum 5 MB</small></span><input name="identityDocument" type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" /></label>
          <label className="upload-field"><UploadCloud /><span><strong>Identity document (back)</strong><small>PDF, JPG, or PNG; maximum 5 MB</small></span><input name="identityDocumentBack" type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" /></label>
          <label className="upload-field"><UploadCloud /><span><strong>Profile picture</strong><small>JPG or PNG; maximum 5 MB</small></span><input name="profilePicture" type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" /></label>
          <label className="upload-field"><UploadCloud /><span><strong>Other document</strong><small>PDF, JPG, or PNG; maximum 5 MB</small></span><input name="otherDocument" type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" /></label>
        </div></fieldset>
        <div className="consents">
          <label><input name="declarationAccepted" type="checkbox" required /> I confirm this application is accurate and complete.</label>
          <label><input name="privacyAccepted" type="checkbox" required /> I consent to recruitment processing under the privacy notice.</label>
          <label><input name="publicOutcomeConsent" type="checkbox" /> If accepted, I allow my first name and last initial, role, location, and acceptance date to appear on the public Results &amp; Careers page. Optional.</label>
        </div>
        {error && <div className="form-error" role="alert">{fieldError ? `${error} ${fieldError}` : error}</div>}
        <button className="button button--wide" disabled={busy || loadingJobs || Boolean(jobsError)}>{busy ? 'Submitting securely...' : 'Submit application'}</button>
      </form>
    </div></section>
  )
}
