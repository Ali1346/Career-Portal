import { useEffect, useRef, useState } from 'react'
import { ArrowRight, BellRing, BriefcaseBusiness, ClipboardCheck, ShieldCheck, X } from 'lucide-react'
import { api } from '../lib/api'
import { pathFor } from '../lib/navigation'

type Announcement = { id: string; title: string; body: string; linkUrl: string | null }

export function AnnouncementPopup() {
  const [announcement, setAnnouncement] = useState<Announcement | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void api<{ announcement: Announcement | null }>('/api/announcements/active')
      .then((data) => setAnnouncement(data.announcement)).catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!announcement || dismissed) return
    const previousFocus = document.activeElement as HTMLElement | null
    const dialog = dialogRef.current
    const focusable = dialog?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? []
    focusable[0]?.focus()
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setDismissed(true)
      if (event.key !== 'Tab' || !focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => { document.removeEventListener('keydown', handleKeyDown); previousFocus?.focus() }
  }, [announcement, dismissed])

  if (!announcement || dismissed) return null
  return (
    <div className="popup-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDismissed(true) }}>
      <div ref={dialogRef} className="popup-card" role="dialog" aria-modal="true" aria-labelledby="popup-title" aria-describedby="popup-description">
        <button className="popup-close" type="button" aria-label="Close announcement" onClick={() => setDismissed(true)}><X size={20} /></button>
        <div className="popup-icon" aria-hidden="true"><BellRing /></div>
        <span className="page-kicker">Career Portal update</span>
        <h2 id="popup-title">{announcement.title}</h2>
        <p id="popup-description">{announcement.body}</p>
        <div className="popup-actions">
          <a href={announcement.linkUrl || '/#jobs'}><BriefcaseBusiness /><span><strong>View all jobs</strong><small>See current opportunities</small></span><ArrowRight /></a>
          <a href={pathFor('status')}><ClipboardCheck /><span><strong>Track application</strong><small>Check your current status</small></span><ArrowRight /></a>
          <a href={pathFor('invigilators')}><ShieldCheck /><span><strong>Invigilator portal</strong><small>Manage referral numbers</small></span><ArrowRight /></a>
        </div>
        <button className="popup-dismiss" type="button" onClick={() => setDismissed(true)}>Continue to Career Portal</button>
      </div>
    </div>
  )
}
