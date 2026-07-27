export function Brand({ light = false }: { light?: boolean }) {
  const portalName = import.meta.env.VITE_PORTAL_NAME || 'Career Portal'
  return (
    <a className={`brand ${light ? 'brand--light' : ''}`} href="/" aria-label={`${portalName} home`}>
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <path d="M8 11.5h24v19H8z" />
        <path d="M14 11.5V8h12v3.5M8 18h24M16 22h8M20 18v12.5" />
      </svg>
      <span>{portalName}</span>
    </a>
  )
}
