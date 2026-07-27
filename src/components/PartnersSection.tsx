const DEPARTMENTS = [
  { name: 'VIPKid', href: 'https://www.vipkid.com/teach' },
  { name: 'Cambly', href: 'https://www.cambly.com/english?lang=en' },
  { name: 'Clickworker', href: 'https://www.clickworker.com/clickworker/' },
  { name: 'TELUS International', href: 'https://www.telusinternational.ai/' },
  { name: 'MTurk', href: 'https://www.mturk.com/' },
  { name: 'Concentrix', href: 'https://www.concentrix.com/' },
  { name: 'Appen', href: 'https://www.appen.com/' },
  { name: 'Foundever', href: 'https://foundever.com/' },
]

export function PartnersSection() {
  return (
    <section className="partners section" aria-label="Departments we work with">
      <div className="container">
        <div className="section-heading partners-heading"><h2>Departments we work with</h2><p>Select a department to visit its official website and learn more about its opportunities.</p></div>
        <ul className="partners-list">
          {DEPARTMENTS.map(({ name, href }) => (
            <li key={name}><a href={href} target="_blank" rel="noreferrer" aria-label={`Visit ${name} official website`}><strong>{name}</strong><span aria-hidden="true">↗</span></a></li>
          ))}
        </ul>
      </div>
    </section>
  )
}
