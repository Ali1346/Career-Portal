import { useEffect, useState } from 'react'
import { BellRing, ArrowRight } from 'lucide-react'
import { api, type Job } from '../lib/api'
import { pathFor } from '../lib/navigation'

// NTS/CTS-style vertical "Important Updates" ticker: every open role scrolls
// continuously; each row links straight to the online application for that job.
export function JobsTicker() {
  const [jobs, setJobs] = useState<Job[]>([])

  useEffect(() => {
    let active = true
    void api<{ jobs: Job[] }>('/api/jobs')
      .then((data) => { if (active) setJobs(data.jobs) })
      .catch(() => undefined)
    return () => { active = false }
  }, [])

  if (!jobs.length) return null

  // Duplicate the list so the upward scroll loops seamlessly.
  const loop = [...jobs, ...jobs]
  // Slower for longer lists; ~3.2s of travel per job.
  const durationSeconds = Math.max(18, jobs.length * 3.2)

  return (
    <aside className="jobs-ticker" aria-label="Important updates — current job openings">
      <div className="jobs-ticker-head">
        <span className="jobs-ticker-badge"><BellRing size={16} /> Important Updates</span>
        <a className="jobs-ticker-all" href={pathFor('apply')}>Apply online <ArrowRight size={14} /></a>
      </div>
      <div className="jobs-ticker-viewport">
        <ul className="jobs-ticker-track" style={{ animationDuration: `${durationSeconds}s` }}>
          {loop.map((job, index) => (
            <li className="jobs-ticker-item" key={`${job.id}-${index}`} aria-hidden={index >= jobs.length}>
              <span className="jobs-ticker-tag">New</span>
              <span className="jobs-ticker-body">
                <strong>{job.title}</strong>
                <small>{job.description}</small>
              </span>
              <a
                className="button button--small jobs-ticker-apply"
                href={`${pathFor('apply')}?job=${encodeURIComponent(job.id)}`}
                aria-label={`Apply for ${job.title}`}
                tabIndex={index >= jobs.length ? -1 : undefined}
              >
                Apply <ArrowRight size={14} />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  )
}
