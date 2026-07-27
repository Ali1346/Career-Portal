import { useEffect, useState } from 'react'
import {
  ArrowRight, BellRing, BookOpen, BriefcaseBusiness, CheckCircle2,
  ClipboardList, Code2, FileText, Globe2, Headset, Keyboard, Languages, MapPin,
  MessageCircle, NotebookPen, Search, ShieldCheck, UserRound, UserRoundCog,
  UserRoundSearch, UsersRound, WalletCards,
} from 'lucide-react'
import { api, type Job } from '../lib/api'
import { pathFor } from '../lib/navigation'
import { PartnersSection } from '../components/PartnersSection'
import { HomeHero } from '../components/HomeHero'

const steps = [
  { icon: Search, title: 'Discover a role', text: 'Explore verified opportunities that match your skills and goals.' },
  { icon: UserRoundSearch, title: 'Create your profile', text: 'Add your experience, qualifications, and contact details once.' },
  { icon: ShieldCheck, title: 'Submit securely', text: 'Upload your documents through a protected application workflow.' },
  { icon: BellRing, title: 'Track every update', text: 'Use your private reference number to follow every decision.' },
]

function JobIcon({ title }: { title: string }) {
  if (/teaching/i.test(title)) return <BookOpen />
  if (/data entry/i.test(title)) return <Keyboard />
  if (/call|chat/i.test(title)) return <Headset />
  if (/translator/i.test(title)) return <Languages />
  if (/account/i.test(title)) return <UserRoundCog />
  if (/assignment/i.test(title)) return <NotebookPen />
  if (/virtual assistant/i.test(title)) return <UserRound />
  if (/cyber/i.test(title)) return <ShieldCheck />
  if (/project/i.test(title)) return <ClipboardList />
  if (/software/i.test(title)) return <Code2 />
  return <BriefcaseBusiness />
}

export function HomePage() {
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError('')
    void api<{ jobs: Job[] }>('/api/jobs')
      .then((data) => { if (active) setJobs(data.jobs) })
      .catch((error: Error) => { if (active) setLoadError(error.message || 'Unable to load open roles.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  return (
    <>
      <HomeHero />

      <section className="opportunities section" id="jobs">
        <div className="container">
          <div className="section-heading-row">
            <div><h2>Current opportunities</h2><p>Verified roles, clear requirements, and one secure application process.</p></div>
            <a className="subtle-link" href={pathFor('apply')}>Start an application <ArrowRight size={17} /></a>
          </div>
          {loadError && <div className="form-error" role="alert">Unable to load open roles. Confirm the API is running, then refresh this page.</div>}
          <div className="job-card-grid" aria-label="Open roles" aria-busy={loading}>
            {loading && <div className="empty-row job-grid-message">Loading open roles...</div>}
            {!loading && !loadError && jobs.map((job) => (
              <JobCard job={job} key={job.id} />
            ))}
            {!loading && !loadError && !jobs.length && <div className="empty-row job-grid-message">No open roles are published yet.</div>}
          </div>
        </div>
      </section>

      <section className="about-section section" id="about">
        <div className="container about-grid">
          <div className="about-copy">
            <span className="page-kicker">About Career Portal</span>
            <h2>A clearer, safer way to connect people with online work.</h2>
            <p>Career Portal brings current opportunities, protected applications, status tracking, candidate support, and invigilator referrals into one professional system. Our goal is to make every step understandable, traceable, and easier to manage.</p>
            <div className="about-values">
              <article><CheckCircle2 /><span><strong>Verified opportunities</strong><small>Published roles follow one consistent application process.</small></span></article>
              <article><ShieldCheck /><span><strong>Secure tracking</strong><small>Applicants use private reference numbers instead of public records.</small></span></article>
              <article><UsersRound /><span><strong>People first</strong><small>Candidates and invigilators each receive a focused workspace.</small></span></article>
              <article><Globe2 /><span><strong>Built for online work</strong><small>Responsive access supports applicants across countries and devices.</small></span></article>
            </div>
            <div className="about-actions"><a className="button" href={pathFor('apply')}>Start an application</a><a className="subtle-link" href="#how-it-works">See how it works <ArrowRight /></a></div>
          </div>
          <figure className="about-media">
            <img src="/assets/carousel/application-support.png" alt="A recruitment adviser helping a candidate review an online application" loading="lazy" />
            <figcaption><ShieldCheck /><span><strong>One connected portal</strong><small>Jobs, applications, referrals, verification, and support.</small></span></figcaption>
          </figure>
        </div>
      </section>

      <section className="process-section section" id="how-it-works">
        <div className="container">
          <div className="section-heading"><h2>One application. A clearer path.</h2><p>From discovery to decision, every step stays simple and transparent.</p></div>
          <div className="process-timeline">
            {steps.map(({ icon: Icon, title, text }, index) => <article className="timeline-step" key={title}><div className="timeline-icon"><Icon /></div><span>0{index + 1}</span><h3>{title}</h3><p>{text}</p></article>)}
          </div>
        </div>
      </section>

      <section className="referral-feature section">
        <div className="container referral-feature-grid">
          <div className="referral-pitch"><span className="page-kicker">How invigilator referrals are managed</span><h2>One profile. One clear list. Every APP-number checked.</h2><p className="referral-reward"><strong>$1</strong> for every genuine verified application.</p><p>The invigilator creates a private profile and adds each candidate's real Career Portal application number. The personal list shows submitted, pending, verified, duplicate, and flagged entries. Admin staff can verify the list against the application database with one action before approving any reward.</p><a className="button" href={pathFor('invigilators')}>Open invigilator portal</a></div>
          <div className="referral-steps">
            <article><span>01</span><UserRoundSearch /><h3>Create a secure profile</h3><p>The invigilator registers identity and contact details, then receives a unique INV-code.</p></article>
            <article><span>02</span><FileText /><h3>Build the candidate list</h3><p>Every real APP-number is added to the invigilator's own referral record.</p></article>
            <article><span>03</span><WalletCards /><h3>Admin verifies and rewards</h3><p>First valid matches earn $1. Reused or missing numbers are rejected automatically.</p></article>
          </div>
        </div>
      </section>

      <PartnersSection />

      <section className="trust-results-band">
        <div className="container trust-results-inner">
          <ShieldCheck />
          <div><h2>Trust built on verifiable records, not sample stories.</h2><p>See live roles, server-scored assessment totals, and accepted candidate outcomes shared only with consent.</p></div>
          <a className="button button--ghost" href={pathFor('results')}>View Results &amp; Careers <ArrowRight /></a>
        </div>
      </section>

      <section className="help-band" id="help">
        <div className="container help-band-inner"><div><MessageCircle /><span><strong>Questions before you apply?</strong><small>Our support team is ready to help.</small></span></div><div className="help-actions"><a className="button button--ghost" href="https://wa.me/996552155394" target="_blank" rel="noreferrer">WhatsApp support</a><a className="button button--ghost" href="mailto:alzahidjobs3@gmail.com">Email support</a></div></div>
      </section>
    </>
  )
}

function JobCard({ job }: { job: Job }) {
  const applyUrl = `${pathFor('apply')}?job=${encodeURIComponent(job.id)}`
  return (
    <article className="job-card">
      <div className="job-card-top"><span className="job-card-icon"><JobIcon title={job.title} /></span><span className="available-badge">Available now</span></div>
      <span className="job-department">{job.department}</span>
      <h3><a href={applyUrl}>{job.title}</a></h3>
      <p>{job.description}</p>
      <div className="job-card-meta"><span><BriefcaseBusiness />{job.employmentType}</span><span><MapPin />{job.location}</span></div>
      <a className="job-card-link" href={applyUrl}>View opportunity <ArrowRight /></a>
    </article>
  )
}
