import { useEffect, useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { api } from '../lib/api'

const defaultNumber = (import.meta.env.VITE_SUPPORT_WHATSAPP || '+996552155394').replace(/[^0-9]/g, '')

export function WhatsAppButton() {
  const [number, setNumber] = useState(defaultNumber)
  useEffect(() => {
    void api<{ whatsapp: string | null }>('/api/support-contact')
      .then((data) => setNumber((data.whatsapp || defaultNumber).replace(/[^0-9]/g, '')))
      .catch(() => setNumber(defaultNumber))
  }, [])
  if (!number) return null
  const text = encodeURIComponent(`Hello Career Portal, I need help with my application.\n\nName:\nApplication number:\nIssue:\nPage: ${window.location.href}`)
  return (
    <a className="whatsapp-fab" href={`https://wa.me/${number}?text=${text}`} target="_blank" rel="noreferrer" aria-label="Chat with support on WhatsApp">
      <MessageCircle size={26} /><span>Need help?</span>
    </a>
  )
}
