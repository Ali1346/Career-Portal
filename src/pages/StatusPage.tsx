import { useState, type FormEvent } from 'react'
import { SearchCheck } from 'lucide-react'
import { api, jsonRequest } from '../lib/api'

type StatusResult = { reference: string; status: string; paymentStatus: string; submittedAt: string; jobTitle: string }
type TestResult = { passed: boolean; score: number; total: number; percentage: number; submittedAt: string; title: string; passingScore: number }

export function StatusPage() {
  const [result, setResult] = useState<StatusResult | null>(null)
  const [test, setTest] = useState<TestResult | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setResult(null); setTest(null)
    const values = Object.fromEntries(new FormData(event.currentTarget))
    try {
      const data = await api<{ application: StatusResult; test: TestResult | null }>('/api/application-status', jsonRequest(values))
      setResult(data.application)
      setTest(data.test)
    }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'No matching application found.') }
    finally { setBusy(false) }
  }
  return (
    <section className="utility-page" id="status"><div className="container narrow-shell">
      <SearchCheck size={46} /><h1>Check application status</h1><p>Enter your private application reference and the same email address used on your application.</p>
      <form className="compact-form" onSubmit={submit}>
        <label className="field">Application reference<input name="reference" placeholder="APP-2026-XXXXXXXXXX" pattern="APP-[0-9]{4}-[A-Z2-9]{10}" required /></label>
        <label className="field">Email address<input name="email" type="email" required /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="button" disabled={busy}>{busy ? 'Checking...' : 'Check status'}</button>
      </form>
      {result && <div className="status-result"><span>Current status</span><h2>{result.status.replaceAll('_', ' ')}</h2><dl><div><dt>Position</dt><dd>{result.jobTitle}</dd></div><div><dt>Payment</dt><dd>{result.paymentStatus}</dd></div><div><dt>Reference</dt><dd>{result.reference}</dd></div></dl></div>}
      {result && (
        <div className={`status-result test-result${test ? (test.passed ? ' test-result--passed' : ' test-result--failed') : ''}`}>
          <span>Online test</span>
          {test ? (
            <>
              <h2>{test.passed ? 'Passed' : 'Not passed'}</h2>
              <dl>
                <div><dt>Result</dt><dd>{test.score}/{test.total} ({test.percentage}%)</dd></div>
                <div><dt>Passing score</dt><dd>{test.passingScore}%</dd></div>
                <div><dt>Taken on</dt><dd>{new Date(test.submittedAt).toLocaleDateString()}</dd></div>
              </dl>
            </>
          ) : (
            <p className="test-result-empty">No online test result yet. Sign in and complete the online test to see your score here.</p>
          )}
        </div>
      )}
    </div></section>
  )
}
