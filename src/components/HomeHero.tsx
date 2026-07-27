import { useEffect, useState } from 'react'
import {
  BriefcaseBusiness, ChevronLeft, ChevronRight, ClipboardCheck,
  FileCheck2, Pause, Play, UserRoundCheck,
} from 'lucide-react'
import { pathFor } from '../lib/navigation'
import { JobsTicker } from './JobsTicker'

const slides = [
  {
    image: '/assets/carousel/online-teaching.png',
    alt: 'An online teacher leading a remote lesson from a professional workspace',
    title: 'Verified online jobs. Secure applications. Real progress.',
    text: 'Explore current opportunities, submit one protected application, and follow every update from one trusted portal.',
  },
  {
    image: '/assets/carousel/assessment-center.png',
    alt: 'Candidates completing a supervised computer-based assessment',
    title: 'Professional assessments. Clear guidance. Trusted process.',
    text: 'Take the 20-question online test for the role you applied for and save your verified result to your candidate account.',
  },
  {
    image: '/assets/carousel/application-support.png',
    alt: 'A recruitment adviser helping a candidate complete an online application',
    title: 'Submit once. Track every step.',
    text: 'Create your candidate profile, apply for a suitable role, and keep your private application reference safe.',
  },
  {
    image: '/assets/carousel/career-success.png',
    alt: 'A professional celebrating a successful career opportunity with a mentor',
    title: 'Opportunity starts with a verified application.',
    text: 'Apply with confidence and use the status tracker to stay informed from payment through the final decision.',
  },
]

const actions = [
  { icon: FileCheck2, title: 'Take Online Test', text: 'Complete a timed career-readiness assessment.', href: pathFor('test') },
  { icon: BriefcaseBusiness, title: 'View Available Jobs', text: 'Review all ten roles currently accepting applications.', href: '/#jobs' },
  { icon: ClipboardCheck, title: 'Track Application', text: 'Check progress using your private APP-number.', href: pathFor('status') },
  { icon: UserRoundCheck, title: 'Invigilator Referrals', text: 'Manage genuine candidate application numbers.', href: pathFor('invigilators') },
]

export function HomeHero() {
  const [activeSlide, setActiveSlide] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (paused || reduceMotion) return undefined
    const timer = window.setInterval(() => setActiveSlide((current) => (current + 1) % slides.length), 6500)
    return () => window.clearInterval(timer)
  }, [paused])

  return (
    <section className="home-hero" id="home" aria-label="Career Portal introduction">
      <div className="container home-hero-grid">
        <div className="hero-carousel" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
          <div className="hero-slides">
            {slides.map((slide, index) => (
              <article className={`hero-slide${index === activeSlide ? ' hero-slide--active' : ''}`} key={slide.image} aria-hidden={index !== activeSlide}>
                <img src={slide.image} alt={index === activeSlide ? slide.alt : ''} loading={index === 0 ? 'eager' : 'lazy'} fetchPriority={index === 0 ? 'high' : 'auto'} />
                <div className="hero-slide-copy">
                  <h1>{slide.title}</h1>
                  <p>{slide.text}</p>
                  <div className="hero-slide-actions">
                    <a className="button" href="#jobs">Explore open roles</a>
                    <a className="hero-text-link" href={pathFor('test')}>Take online test</a>
                  </div>
                </div>
              </article>
            ))}
          </div>
          <button className="carousel-arrow carousel-arrow--previous" type="button" onClick={() => setActiveSlide((current) => (current - 1 + slides.length) % slides.length)} aria-label="Show previous homepage image"><ChevronLeft /></button>
          <button className="carousel-arrow carousel-arrow--next" type="button" onClick={() => setActiveSlide((current) => (current + 1) % slides.length)} aria-label="Show next homepage image"><ChevronRight /></button>
          <div className="carousel-controls">
            <div className="carousel-dots" aria-label="Choose homepage image">
              {slides.map((slide, index) => <button type="button" key={slide.image} className={index === activeSlide ? 'active' : ''} onClick={() => setActiveSlide(index)} aria-label={`Show image ${index + 1}`} aria-current={index === activeSlide ? 'true' : undefined} />)}
            </div>
            <button className="carousel-pause" type="button" onClick={() => setPaused((value) => !value)} aria-label={paused ? 'Resume automatic image rotation' : 'Pause automatic image rotation'}>{paused ? <Play /> : <Pause />}</button>
          </div>
        </div>

        <JobsTicker />
      </div>

      <div className="next-step-panel container" aria-labelledby="next-step-title">
        <h2 id="next-step-title">Choose your next step</h2>
        <div className="next-step-grid">
          {actions.map(({ icon: Icon, title, text, href }) => (
            <a href={href} key={title}><Icon /><span><strong>{title}</strong><small>{text}</small></span><ChevronRight /></a>
          ))}
        </div>
      </div>
    </section>
  )
}
