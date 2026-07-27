import { useEffect, useState } from 'react'
import {
  ArrowRight, BadgeCheck, Building2, CalendarDays, CheckCircle2, ClipboardCheck,
  LockKeyhole, MapPin, Server, ShieldCheck, UserRoundCheck,
} from 'lucide-react'
import { api, type Job } from '../lib/api'
import { pathFor } from '../lib/navigation'

type WorkingProfessional = {
  publicName: string
  avatarInitials: string
  jobCategory: string
  role: string
  department: string
  location: string
  startMonthYear: string
  consentConfirmed: true
}

type PublicResults = {
  openJobs: Job[]
  workingProfessionals: WorkingProfessional[]
  assessment: { completed: number; passed: number; passRate: number | null }
}

export function ResultsPage() {
  const [data, setData] = useState<PublicResults | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void api<PublicResults>('/api/public-results')
      .then((value) => { if (active) setData(value) })
      .catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : 'Unable to load verified results.') })
    return () => { active = false }
  }, [])

  return (
    <section className="results-page">
      <div className="results-hero">
        <div className="container results-hero-grid">
          <div className="results-hero-copy">
            <span className="results-page-kicker">Verified Results &amp; Success Stories</span>
            <h1>Real people. Verified progress.</h1>
            <p>Explore live roles, understand how online assessments are scored, and meet professionals who have chosen to share their current work success.</p>
            <div className="results-hero-actions">
              <a className="button" href="#open-opportunities">View open roles</a>
              <a className="button button--ghost" href={pathFor('test')}>Take the online test</a>
            </div>
          </div>
          <div className="results-workflow" aria-label="Verified outcome workflow">
            <div className="results-workflow-screen"><ClipboardCheck /></div>
            <ol>
              <li><span><ClipboardCheck /></span><strong>Test completed</strong></li>
              <li><span><ShieldCheck /></span><strong>Server scored</strong></li>
              <li><span><UserRoundCheck /></span><strong>Shared with consent</strong></li>
            </ol>
          </div>
        </div>
      </div>

      <section className="results-verification">
        <div className="container">
          <h2>How results are verified</h2>
          <div className="results-verification-grid">
            <article><Server /><h3>Server-scored tests</h3><p>Questions are delivered to signed-in candidates and scored on secure servers. Correct answers never come from the browser.</p></article>
            <article><CheckCircle2 /><h3>Payment-confirmed applications</h3><p>An application enters the review queue only after its payment provider confirms the transaction, amount, and currency.</p></article>
            <article><UserRoundCheck /><h3>Candidate-consented outcomes</h3><p>Accepted outcomes appear publicly only when the candidate explicitly chose to share an anonymized result.</p></article>
          </div>
          {data?.assessment.completed ? (
            <p className="results-live-note"><strong>{data.assessment.completed}</strong> verified assessment {data.assessment.completed === 1 ? 'result' : 'results'} recorded{data.assessment.passRate === null ? '.' : `, with a ${data.assessment.passRate}% aggregate pass rate.`}</p>
          ) : null}
        </div>
      </section>

      <section className="section results-professionals" aria-labelledby="working-professionals-title">
        <div className="container">
          <div className="section-heading-row results-professionals-heading">
            <div>
              <span className="results-page-kicker">Success stories</span>
              <h2 id="working-professionals-title">Currently working across our roles</h2>
              <p>These professionals confirmed that their public details may be shared. Default avatars protect privacy while keeping every profile clear and credible.</p>
            </div>
            <div className="results-consent-badge">
              <BadgeCheck aria-hidden="true" />
              <span><strong>10 profiles</strong>Published with consent</span>
            </div>
          </div>

          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="results-professionals-grid">
            {data?.workingProfessionals.map((professional) => (
              <article className="professional-card" key={professional.jobCategory}>
                <div className="professional-card-top">
                  <span className="professional-avatar" aria-hidden="true">{professional.avatarInitials}</span>
                  <span className="professional-category">{professional.jobCategory}</span>
                </div>
                <h3>{professional.publicName}</h3>
                <p className="professional-role">{professional.role}</p>
                <dl>
                  <div><dt><Building2 aria-hidden="true" /> Department</dt><dd>{professional.department}</dd></div>
                  <div><dt><MapPin aria-hidden="true" /> Location</dt><dd>{professional.location}</dd></div>
                  <div><dt><CalendarDays aria-hidden="true" /> Working since</dt><dd>{professional.startMonthYear}</dd></div>
                </dl>
                <span className="professional-consent"><BadgeCheck aria-hidden="true" /> Consent confirmed</span>
              </article>
            ))}
          </div>
          {!data && !error && <p className="results-professionals-loading">Loading verified professional profiles...</p>}
        </div>
      </section>

      <section className="section results-jobs" id="open-opportunities">
        <div className="container">
          <div className="section-heading-row">
            <div><h2>Open opportunities</h2><p>Explore current roles and apply when you are ready.</p></div>
            <a className="subtle-link" href="/#jobs">View all jobs <ArrowRight /></a>
          </div>
          <div className="results-table-wrap">
            <table className="results-table results-jobs-table">
              <thead><tr><th>Role</th><th>Department</th><th>Location</th><th>Work type</th><th>Action</th></tr></thead>
              <tbody>
                {data?.openJobs.map((job) => (
                  <tr key={job.id}>
                    <td><strong>{job.title}</strong></td><td>{job.department}</td><td>{job.location}</td><td>{job.employmentType}</td>
                    <td><a className="button button--small" href={`${pathFor('apply')}?job=${encodeURIComponent(job.id)}`}>Apply</a></td>
                  </tr>
                ))}
                {!data && !error && <tr><td colSpan={5}>Loading open opportunities...</td></tr>}
                {data && !data.openJobs.length && <tr><td colSpan={5}>No open roles are published yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="results-privacy">
        <div className="container results-privacy-inner">
          <span><LockKeyhole /></span>
          <div><h2>Your data. Your choice. Always.</h2><p>Private scores, contact details, application references, and identity records are never published. Public outcomes require explicit candidate consent.</p></div>
          <a className="subtle-link" href={pathFor('complaints')}>Report a concern <ArrowRight /></a>
        </div>
      </section>
    </section>
  )
}
