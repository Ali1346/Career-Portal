import { useState } from 'react'
import { Menu, X } from 'lucide-react'
import { Brand } from './Brand'
import { pathFor } from '../lib/navigation'

const links = [
  ['Home', '/#home'],
  ['Jobs', '/#jobs'],
  ['Online Test', pathFor('test')],
  ['About', '/#about'],
  ['How it works', '/#how-it-works'],
  ['Invigilators', pathFor('invigilators')],
  ['Track application', pathFor('status')],
  ['Complaints', pathFor('complaints')],
  ['Verified Results & Success Stories', pathFor('results')],
]

export function Header({ email, onSignOut }: { email: string | null; onSignOut: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <header className="site-header">
      <div className="container header-inner">
        <Brand />
        <button className="menu-button" type="button" aria-label="Toggle navigation" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? <X /> : <Menu />}
        </button>
        <nav className={open ? 'main-nav main-nav--open' : 'main-nav'} aria-label="Primary navigation">
          {links.map(([label, href]) => <a key={href} href={href} onClick={() => setOpen(false)}>{label}</a>)}
          {email
            ? <>
                <a href={pathFor('dashboard')} onClick={() => setOpen(false)}>My dashboard</a>
                <span className="nav-account" title={email}>{email}</span>
                <button className="nav-signout" type="button" onClick={() => { setOpen(false); onSignOut() }}>Sign out</button>
              </>
            : <a href={pathFor('login')} onClick={() => setOpen(false)}>Sign in</a>}
          <a className="button button--small" href={pathFor('apply')} onClick={() => setOpen(false)}>Apply now</a>
        </nav>
      </div>
    </header>
  )
}
