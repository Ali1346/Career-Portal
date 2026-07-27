import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BriefcaseBusiness, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock3,
  FileCheck2, LockKeyhole, ShieldCheck, Target,
} from 'lucide-react'
import { api, jsonRequest } from '../lib/api'
import { pathFor } from '../lib/navigation'

type TestResult = { score: number; total: number; percentage: number; passed: boolean; submittedAt: string }
type AssessmentSummary = {
  id: string
  title: string
  description: string
  durationMinutes: number
  passingScore: number
  questionCount: number
  jobId: string
  jobTitle: string
  applicationReference: string | null
  applicationStatus: string | null
  paymentStatus: string | null
  previousAttempt: TestResult | null
}
type Question = { id: string; prompt: string; options: string[] }
type Assessment = Omit<AssessmentSummary, 'questionCount' | 'applicationStatus' | 'paymentStatus'> & {
  questions: Question[]
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0')
  return `${minutes}:${(seconds % 60).toString().padStart(2, '0')}`
}

export function OnlineTestPage() {
  const [catalog, setCatalog] = useState<AssessmentSummary[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [loadingAssessment, setLoadingAssessment] = useState('')
  const [assessment, setAssessment] = useState<Assessment | null>(null)
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [current, setCurrent] = useState(0)
  const [started, setStarted] = useState(false)
  const [remaining, setRemaining] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<TestResult | null>(null)

  const loadAssessment = useCallback(async (id: string) => {
    setLoadingAssessment(id)
    setError('')
    try {
      const { assessment: value } = await api<{ assessment: Assessment }>(`/api/assessments/${id}`)
      setAssessment(value)
      setResult(value.previousAttempt)
      setAnswers({})
      setCurrent(0)
      setStarted(false)
      setRemaining(value.durationMinutes * 60)
      window.history.replaceState({}, '', `${pathFor('test')}?assessment=${encodeURIComponent(id)}`)
      window.scrollTo({ top: 0, behavior: 'instant' })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to load this role test.')
    } finally {
      setLoadingAssessment('')
    }
  }, [])

  useEffect(() => {
    let active = true
    void api<{ assessments: AssessmentSummary[] }>('/api/assessments')
      .then(({ assessments }) => {
        if (!active) return
        setCatalog(assessments)
        const requested = new URLSearchParams(window.location.search).get('assessment')
        const selected = assessments.find((item) => item.id === requested && item.applicationReference)
        if (selected) void loadAssessment(selected.id)
      })
      .catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : 'Unable to load role tests.') })
      .finally(() => { if (active) setCatalogLoading(false) })
    return () => { active = false }
  }, [loadAssessment])

  const allAnswered = assessment ? Object.keys(answers).length === assessment.questions.length : false
  const question = assessment?.questions[current]
  const progress = assessment ? Math.round((Object.keys(answers).length / assessment.questions.length) * 100) : 0

  const submitTest = useCallback(async () => {
    if (!assessment || busy) return
    setBusy(true)
    setError('')
    try {
      const response = await api<{ result: TestResult }>(
        `/api/assessments/${assessment.id}/attempts`,
        jsonRequest({ answers: Object.fromEntries(assessment.questions.map((item) => [item.id, answers[item.id] ?? -1])) }),
      )
      setResult(response.result)
      setStarted(false)
      setCatalog((items) => items.map((item) => item.id === assessment.id ? { ...item, previousAttempt: response.result } : item))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to submit test.')
    } finally {
      setBusy(false)
    }
  }, [answers, assessment, busy])

  useEffect(() => {
    if (!started || result || remaining <= 0) return undefined
    const timer = window.setInterval(() => setRemaining((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [started, result, remaining])

  useEffect(() => {
    if (started && remaining === 0 && assessment && !result) void submitTest()
  }, [remaining, started, assessment, result, submitTest])

  const answered = useMemo(() => new Set(Object.keys(answers)), [answers])

  function showCatalog() {
    setAssessment(null)
    setResult(null)
    setStarted(false)
    setError('')
    window.history.replaceState({}, '', pathFor('test'))
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  function startTest() {
    setStarted(true)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  if (!assessment) return (
    <section className="test-page">
      <div className="container role-test-catalog">
        <header className="role-test-heading">
          <span className="page-kicker">Role-based online assessments</span>
          <h1>Take the test for the job you applied for</h1>
          <p>Every available role has its own professional 20-question assessment. Sign in with your candidate account and apply for a role to unlock the matching test.</p>
          <div className="role-test-standard">
            <span><FileCheck2 /><strong>20</strong><small>questions per role</small></span>
            <span><Clock3 /><strong>25</strong><small>minutes</small></span>
            <span><Target /><strong>70%</strong><small>pass score (14/20)</small></span>
          </div>
        </header>

        {error && <div className="form-error role-test-error" role="alert">{error} <a href={pathFor('login')}>Sign in</a></div>}
        {catalogLoading ? <p className="role-test-loading">Loading your role tests...</p> : (
          <div className="role-test-grid">
            {catalog.map((item) => {
              const eligible = Boolean(item.applicationReference)
              const completed = Boolean(item.previousAttempt)
              return (
                <article className={`role-test-card${eligible ? ' eligible' : ' locked'}${completed ? ' completed' : ''}`} key={item.id}>
                  <div className="role-test-card-top">
                    <span className="role-test-icon">{completed ? <CheckCircle2 /> : eligible ? <BriefcaseBusiness /> : <LockKeyhole />}</span>
                    <span className={`role-test-badge ${completed ? 'complete' : eligible ? 'available' : 'locked'}`}>
                      {completed ? 'Result saved' : eligible ? 'Ready to take' : 'Application required'}
                    </span>
                  </div>
                  <h2>{item.jobTitle}</h2>
                  <p>{item.description}</p>
                  <dl>
                    <div><dt>Questions</dt><dd>{item.questionCount}</dd></div>
                    <div><dt>Time</dt><dd>{item.durationMinutes} min</dd></div>
                    <div><dt>Pass</dt><dd>{item.passingScore}%</dd></div>
                  </dl>
                  {item.applicationReference && <small className="role-test-reference">Application: {item.applicationReference}</small>}
                  {completed && item.previousAttempt ? (
                    <button className="button" type="button" disabled={loadingAssessment === item.id} onClick={() => void loadAssessment(item.id)}>
                      {loadingAssessment === item.id ? 'Loading...' : `View result · ${item.previousAttempt.percentage}%`}
                    </button>
                  ) : eligible ? (
                    <button className="button" type="button" disabled={loadingAssessment === item.id} onClick={() => void loadAssessment(item.id)}>
                      {loadingAssessment === item.id ? 'Loading...' : 'Open role test'}
                    </button>
                  ) : (
                    <a className="button button--ghost-dark" href={`${pathFor('apply')}?job=${encodeURIComponent(item.jobId)}`}>Apply to unlock</a>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )

  if (result) return (
    <section className="test-page">
      <div className="container test-result-shell">
        <span className={`test-result-icon ${result.passed ? 'passed' : 'review'}`}>{result.passed ? <Check /> : <Target />}</span>
        <span className="page-kicker">{assessment.jobTitle} · saved result</span>
        <h1>{result.passed ? 'Role test passed.' : 'Test completed. Review and strengthen your role skills.'}</h1>
        <p>Your verified {assessment.jobTitle} score is saved privately to your candidate account.</p>
        <div className="test-score"><strong>{result.percentage}%</strong><span>{result.score} correct out of {result.total}</span></div>
        <div className="test-result-note"><ShieldCheck /><span><strong>{result.passed ? 'Pass score achieved' : 'Pass score not achieved'}</strong><small>Required score: {assessment.passingScore}% (14 of 20)</small></span></div>
        <button className="button" type="button" onClick={showCatalog}>View all role tests</button>
      </div>
    </section>
  )

  if (!started) return (
    <section className="test-page">
      <div className="container">
        <button className="text-link role-test-back" type="button" onClick={showCatalog}><ChevronLeft /> All role tests</button>
        <div className="test-intro-grid">
          <div className="test-intro-copy">
            <span className="page-kicker">{assessment.jobTitle} assessment</span>
            <h1>{assessment.title}</h1>
            <p>{assessment.description}</p>
            <small className="role-test-reference">Application: {assessment.applicationReference}</small>
            <div className="test-facts">
              <article><FileCheck2 /><span><small>Questions</small><strong>{assessment.questions.length}</strong></span></article>
              <article><Clock3 /><span><small>Time</small><strong>{assessment.durationMinutes} minutes</strong></span></article>
              <article><Target /><span><small>Pass score</small><strong>{assessment.passingScore}% · 14/20</strong></span></article>
            </div>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="button" type="button" onClick={startTest}>Start secure role test</button>
          </div>
          <aside className="test-rules-card">
            <LockKeyhole />
            <h2>Before you begin</h2>
            <ol>
              <li>This test contains 20 questions written for the {assessment.jobTitle} role.</li>
              <li>Answer every question within 25 minutes.</li>
              <li>Your answers are scored securely by the server.</li>
              <li>One verified result is stored for this role.</li>
            </ol>
          </aside>
        </div>
      </div>
    </section>
  )

  return (
    <section className="test-page">
      <div className="container test-workspace">
        <div className="test-workspace-main">
          <div className="test-overview">
            <span><FileCheck2 /><small>{assessment.jobTitle}</small><strong>{assessment.questions.length} questions</strong></span>
            <span><Clock3 /><small>Time remaining</small><strong className={remaining < 120 ? 'time-warning' : ''}>{formatTime(remaining)}</strong></span>
            <span><Target /><small>Pass score</small><strong>{assessment.passingScore}% · 14/20</strong></span>
            <span><ShieldCheck /><small>Answered</small><strong>{Object.keys(answers).length}/{assessment.questions.length}</strong></span>
          </div>
          <article className="test-question-card">
            <div className="test-question-heading"><strong>Question {current + 1} of {assessment.questions.length}</strong><span>{progress}% complete</span></div>
            <div className="test-progress"><span style={{ width: `${progress}%` }} /></div>
            <h1>{question?.prompt}</h1>
            <div className="test-options" role="radiogroup" aria-label="Answer options">
              {question?.options.map((option, index) => (
                <label className={answers[question.id] === index ? 'selected' : ''} key={option}>
                  <input type="radio" name={question.id} checked={answers[question.id] === index} onChange={() => setAnswers((value) => ({ ...value, [question.id]: index }))} />
                  <span>{String.fromCharCode(65 + index)}</span><strong>{option}</strong>
                </label>
              ))}
            </div>
            <div className="test-question-actions">
              <button className="button button--ghost-dark" type="button" disabled={current === 0} onClick={() => setCurrent((value) => value - 1)}><ChevronLeft /> Previous</button>
              {current < assessment.questions.length - 1
                ? <button className="button" type="button" onClick={() => setCurrent((value) => value + 1)}>Save &amp; next <ChevronRight /></button>
                : <button className="button" type="button" disabled={!allAnswered || busy} onClick={() => void submitTest()}>{busy ? 'Submitting...' : 'Submit test'} <Check /></button>}
            </div>
          </article>
        </div>
        <aside className="test-navigator">
          <h2>Question navigator</h2>
          <div className="test-number-grid">
            {assessment.questions.map((item, index) => <button type="button" key={item.id} className={`${index === current ? 'current' : ''} ${answered.has(item.id) ? 'answered' : ''}`} onClick={() => setCurrent(index)}>{index + 1}</button>)}
          </div>
          <div className="test-key"><span><i className="answered" />Answered</span><span><i className="current" />Current</span><span><i />Unanswered</span></div>
          <div className="test-security-note"><LockKeyhole /><span><strong>Private and server-scored</strong><small>Answers are used only for assessment and recruitment review.</small></span></div>
          {error && <div className="form-error" role="alert">{error}</div>}
        </aside>
      </div>
    </section>
  )
}
