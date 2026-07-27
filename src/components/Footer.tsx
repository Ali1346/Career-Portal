import { Brand } from './Brand'
import { Facebook, Instagram, Twitter, Youtube, type LucideIcon } from 'lucide-react'

type SocialLink = { label: string; url?: string; icon: LucideIcon }

export function Footer() {
  const portalName = import.meta.env.VITE_PORTAL_NAME || 'Career Portal'
  const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL || 'alzahidjobs3@gmail.com'
  const supportWhatsApp = import.meta.env.VITE_SUPPORT_WHATSAPP || '+996552155394'
  const socialLinks: SocialLink[] = [
    { label: 'Facebook', url: import.meta.env.VITE_SOCIAL_FACEBOOK, icon: Facebook },
    { label: 'YouTube', url: import.meta.env.VITE_SOCIAL_YOUTUBE, icon: Youtube },
    { label: 'Twitter / X', url: import.meta.env.VITE_SOCIAL_TWITTER, icon: Twitter },
    { label: 'Instagram', url: import.meta.env.VITE_SOCIAL_INSTAGRAM, icon: Instagram },
  ]

  return (
    <footer className="site-footer" id="site-footer">
      <div className="container footer-grid">
        <div className="footer-brand"><Brand light /><p>A secure place to discover verified opportunities, submit applications, track progress, and manage invigilator referrals.</p><span className="footer-availability">Support available online</span></div>
        <div className="footer-column"><strong>Quick links</strong><a href="/#home">Home</a><a href="/#jobs">Current opportunities</a><a href="/online-test">Online Test</a><a href="/results">Verified Results &amp; Success Stories</a><a href="/complaints">Complaints</a><a href="/status">Track application</a></div>
        <div className="footer-column"><strong>Popular services</strong><a href="/#jobs">Online Teaching</a><a href="/#jobs">Data Entry</a><a href="/#jobs">Call and Chat Agent</a><a href="/#jobs">Translator</a><a href="/#jobs">Virtual Assistant</a></div>
        <div className="footer-column footer-column--contact"><strong>Contact us</strong><a href={`mailto:${supportEmail}`}>{supportEmail}</a><a href={`https://wa.me/${supportWhatsApp.replace(/[^0-9]/g, '')}`} target="_blank" rel="noreferrer">WhatsApp: {supportWhatsApp}</a><address>Office address: JP Tower, 11F &amp; 14F, 2-7-2 Marunouchi, Chiyoda City, Tokyo 100-7014, Japan</address><span>Questions about applications, accounts, tests, or referrals? Our support team is ready to help.</span></div>
        <div className="footer-column footer-social"><strong>Follow us</strong><div className="social-links">
          {socialLinks.map(({ label, url, icon: Icon }) => url
            ? <a href={url} target="_blank" rel="noreferrer" aria-label={label} key={label}><Icon /><span>{label}</span></a>
            : <span className="social-link--disabled" title={`${label} link can be added at launch`} aria-label={`${label} page coming soon`} key={label}><Icon /><span>{label}</span></span>)}
        </div><small>Social links are ready. Add the official page URLs when the client creates them.</small></div>
      </div>
      <div className="container footer-note">
        <span>&copy; 2026 {portalName}. Candidate data is used only for recruitment and application processing.</span>
        <div className="footer-links"><a href="#privacy">Privacy</a><a href="#terms">Terms</a></div>
      </div>
    </footer>
  )
}
