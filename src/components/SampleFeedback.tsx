import { Quote, Star } from 'lucide-react'

const feedback = [
  { name: 'Ayesha Khan', role: 'Online Teacher — sample outcome', rating: 5, image: '/assets/testimonials/ayesha-k-sample.jpg', quote: 'The practice assessment and application steps were clear from the start.' },
  { name: 'Bilal H.', role: 'Data Entry Specialist — sample outcome', rating: 4, image: '/assets/testimonials/bilal-h-sample.jpg', quote: 'My documents, payment state, and application reference stayed organized in one place.' },
  { name: 'Sana Malik', role: 'Virtual Assistant — sample outcome', rating: 5, image: '/assets/testimonials/sana-m-sample.jpg', quote: 'The status tracker made every next step easy to understand.' },
  { name: 'Omer Raza', role: 'Translator — sample outcome', rating: 4, image: '/assets/testimonials/omer-r-sample.jpg', quote: 'Role information and test instructions were straightforward on mobile.' },
  { name: 'Hamza A.', role: 'Software Developer — sample outcome', rating: 5, image: '/assets/testimonials/hamza-a-sample.jpg', quote: 'The secure online workflow felt professional across every screen.' },
]

export function SampleFeedback() {
  return (
    <section className="feedback-section section" aria-labelledby="feedback-title">
      <div className="container">
        <div className="section-heading feedback-heading">
          <span className="page-kicker">Success story previews</span>
          <h2 id="feedback-title">A professional space for real candidate experiences.</h2>
          <p>These are clearly marked illustrative examples for design review. Verified candidate success stories can replace them after launch.</p>
        </div>
        <div className="feedback-grid">
          {feedback.map((item) => (
            <article className="feedback-card" key={item.name}>
              <span className="sample-story-label">Illustrative sample</span>
              <div className="feedback-stars" aria-label={`Illustrative ${item.rating}-star display`}>{Array.from({ length: 5 }, (_, index) => <Star key={index} className={index < item.rating ? 'active' : 'inactive'} />)}</div>
              <Quote className="feedback-quote-icon" aria-hidden="true" />
              <blockquote>{item.quote}</blockquote>
              <div className="feedback-person"><img src={item.image} alt="Fictional sample profile portrait" /><div><strong>{item.name}</strong><span>{item.role}</span></div></div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
