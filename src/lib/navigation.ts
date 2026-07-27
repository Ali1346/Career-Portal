const legacyRoutes: Record<string, string> = {
  admin: '/admin',
  apply: '/apply',
  status: '/status',
  invigilators: '/invigilators',
  payment: '/payment',
  login: '/login',
  test: '/online-test',
  dashboard: '/dashboard',
  results: '/results',
  complaints: '/complaints',
}

export function pathFor(route: keyof typeof legacyRoutes) {
  return legacyRoutes[route]
}

export function routeFromLocation(location: Location = window.location) {
  const path = location.pathname.replace(/\/+$/, '') || '/'
  if (path === '/admin') return 'admin'
  if (path === '/apply') return 'apply'
  if (path === '/status') return 'status'
  if (path === '/invigilators') return 'invigilators'
  if (path === '/payment') return 'payment'
  if (path === '/login') return 'login'
  if (path === '/online-test') return 'test'
  if (path === '/dashboard') return 'dashboard'
  if (path === '/results') return 'results'
  if (path === '/complaints') return 'complaints'

  const hash = location.hash.slice(1)
  if (hash.startsWith('admin')) return 'admin'
  if (hash.startsWith('apply')) return 'apply'
  if (hash.startsWith('status')) return 'status'
  if (hash.startsWith('invigilators')) return 'invigilators'
  if (hash.startsWith('payment')) return 'payment'
  if (hash.startsWith('login')) return 'login'
  if (hash.startsWith('online-test')) return 'test'
  if (hash.startsWith('dashboard')) return 'dashboard'
  if (hash.startsWith('results')) return 'results'
  if (hash.startsWith('complaints')) return 'complaints'
  return 'home'
}

export function navigate(path: string) {
  window.history.pushState({}, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

export function selectedJobFromLocation(location: Location = window.location) {
  const hashQuery = location.hash.includes('?') ? location.hash.split('?')[1] : ''
  return new URLSearchParams(location.search || hashQuery).get('job') ?? ''
}
