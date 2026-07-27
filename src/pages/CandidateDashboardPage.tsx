import { useEffect, useState } from 'react'
import { ClipboardList, FileText, GraduationCap } from 'lucide-react'
import { api } from '../lib/api'
import { navigate, pathFor } from '../lib/navigation'

type Application = {
  reference: string; status: string; paymentStatus: string; submittedAt: string
  jobId: string; jobTitle: string; assessmentId: string | null
}
type TestAttempt = {
  passed: boolean; score: number; total: number; percentage: number; submittedAt: string
  title: string; passingScore: number; jobId: string; jobTitle: string
}
type Overview = { email: string; applications: Application[]; tests: TestAttempt[] }

function humanize(value: string) {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export function CandidateDashboardPage({ email }: { email: string }) {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void api<Overview>('/api/auth/candidate/overview')
      .then((data) => { if (active) setOverview(data) })
      .catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : 'Unable to load your dashboard.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  if (loading) return <section className="utility-page"><div className="container narrow-shell"><p>Loading your dashboard…</p></div></section>

  return (
    <section className="account-page" id="dashboard">
      <div className="container account-dashboard">
        <header className="dashboard-heading">
          <div><span>Candidate dashboard</span><h1>Your applications and test results</h1><p>{email}</p></div>
          <a className="button button--small" href={pathFor('apply')}>Start a new application</a>
        </header>

        {error && <div className="form-error" role="alert">{error}</div>}

        <section className="dashboard-section">
          <h2><FileText size={20} /> Applications</h2>
          {overview && overview.applications.length ? (
            <div className="referral-table-wrap">
              <table className="referral-table">
                <thead><tr><th>Reference</th><th>Position</th><th>Status</th><th>Payment</th><th>Role test</th><th>Submitted</th></tr></thead>
                <tbody>
                  {overview.applications.map((application) => (
                    <tr key={application.reference}>
                      <td><strong>{application.reference}</strong></td>
                      <td>{application.jobTitle}</td>
                      <td>{humanize(application.status)}</td>
                      <td>{humanize(application.paymentStatus)}</td>
                      <td>{application.assessmentId
                        ? <a className="text-link" href={`${pathFor('test')}?assessment=${encodeURIComponent(application.assessmentId)}`}>Open test</a>
                        : 'Not available'}</td>
                      <td>{new Date(application.submittedAt).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-linked"><ClipboardList /><p>No applications yet. <button type="button" className="text-link" onClick={() => navigate(pathFor('apply'))}>Apply for a role</button>.</p></div>
          )}
        </section>

        <section className="dashboard-section">
          <h2><GraduationCap size={20} /> Online test results</h2>
          {overview && overview.tests.length ? (
            <div className="dashboard-test-grid">
              {overview.tests.map((test) => (
                <article key={`${test.title}-${test.submittedAt}`} className={`status-result test-result${test.passed ? ' test-result--passed' : ' test-result--failed'}`}>
                  <span>{test.jobTitle}</span>
                  <h3>{test.passed ? 'Passed' : 'Not passed'}</h3>
                  <dl>
                    <div><dt>Result</dt><dd>{test.score}/{test.total} ({test.percentage}%)</dd></div>
                    <div><dt>Passing score</dt><dd>{test.passingScore}%</dd></div>
                    <div><dt>Taken on</dt><dd>{new Date(test.submittedAt).toLocaleDateString()}</dd></div>
                  </dl>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-linked"><GraduationCap /><p>No test taken yet. <button type="button" className="text-link" onClick={() => navigate(pathFor('test'))}>Take the online test</button>.</p></div>
          )}
        </section>
      </div>
    </section>
  )
}
