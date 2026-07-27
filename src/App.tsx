import { lazy, Suspense, useEffect, useState } from 'react'
import { Header } from './components/Header'
import { Footer } from './components/Footer'
import { HomePage } from './pages/HomePage'
import { AnnouncementPopup } from './components/AnnouncementPopup'
import { WhatsAppButton } from './components/WhatsAppButton'
import { api, jsonRequest } from './lib/api'
import { navigate, routeFromLocation } from './lib/navigation'

// Admin dashboard is large and staff-only; keep it out of the applicant bundle.
const AdminPage = lazy(() => import('./pages/AdminPage').then((module) => ({ default: module.AdminPage })))
const ApplicationPage = lazy(() => import('./pages/ApplicationPage').then((module) => ({ default: module.ApplicationPage })))
const StatusPage = lazy(() => import('./pages/StatusPage').then((module) => ({ default: module.StatusPage })))
const InvigilatorPage = lazy(() => import('./pages/InvigilatorPage').then((module) => ({ default: module.InvigilatorPage })))
const PaymentPage = lazy(() => import('./pages/PaymentPage').then((module) => ({ default: module.PaymentPage })))
const AuthPage = lazy(() => import('./pages/AuthPage').then((module) => ({ default: module.AuthPage })))
const VerifyPage = lazy(() => import('./pages/VerifyPage').then((module) => ({ default: module.VerifyPage })))
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage').then((module) => ({ default: module.ResetPasswordPage })))
const OnlineTestPage = lazy(() => import('./pages/OnlineTestPage').then((module) => ({ default: module.OnlineTestPage })))
const CandidateDashboardPage = lazy(() => import('./pages/CandidateDashboardPage').then((module) => ({ default: module.CandidateDashboardPage })))
const ResultsPage = lazy(() => import('./pages/ResultsPage').then((module) => ({ default: module.ResultsPage })))
const ComplaintsPage = lazy(() => import('./pages/ComplaintsPage').then((module) => ({ default: module.ComplaintsPage })))

export default function App() {
  const [route, setRoute] = useState(routeFromLocation)
  const [email, setEmail] = useState<string | null>(null)
  const [authReady, setAuthReady] = useState(false)

  useEffect(() => {
    void api<{ email: string }>('/api/auth/candidate/me')
      .then((data) => setEmail(data.email))
      .catch(() => setEmail(null))
      .finally(() => setAuthReady(true))
  }, [])

  useEffect(() => {
    const update = () => {
      const nextRoute = routeFromLocation()
      setRoute(nextRoute)
      window.requestAnimationFrame(() => {
        const anchorId = window.location.hash.slice(1).split('?')[0]
        const anchor = nextRoute === 'home' && anchorId ? document.getElementById(anchorId) : null
        if (anchor) anchor.scrollIntoView({ behavior: 'smooth', block: 'start' })
        else window.scrollTo({ top: 0, behavior: 'instant' })
      })
    }
    window.addEventListener('hashchange', update)
    window.addEventListener('popstate', update)
    return () => {
      window.removeEventListener('hashchange', update)
      window.removeEventListener('popstate', update)
    }
  }, [])

  // Redirect signed-in users away from /login as an effect, not during render.
  useEffect(() => {
    if (route === 'login' && authReady && email) navigate('/apply')
  }, [route, authReady, email])

  async function signOut() {
    await api('/api/auth/candidate/logout', jsonRequest({})).catch(() => undefined)
    setEmail(null)
    navigate('/')
  }

  const query = new URLSearchParams(window.location.search)
  const verifyToken = query.get('verify')
  const resetToken = query.get('reset')
  const invigilatorResetToken = query.get('invigilatorReset')
  const paypalReturn = query.get('payment') === 'paypal-return' && query.get('token')
  const stripeReturn = query.get('payment') === 'stripe-return' && query.get('session_id')

  if (route === 'admin') {
    return (
      <Suspense fallback={<section className="utility-page"><div className="container narrow-shell"><p>Loading...</p></div></section>}>
        <AdminPage />
      </Suspense>
    )
  }

  function content() {
    if (invigilatorResetToken) return <ResetPasswordPage token={invigilatorResetToken} accountType="invigilator" />
    if (resetToken) return <ResetPasswordPage token={resetToken} accountType="candidate" />
    if (verifyToken) return <VerifyPage token={verifyToken} />
    if (paypalReturn) return <PaymentPage paypalOrderId={query.get('token')!} />
    if (stripeReturn) return <PaymentPage stripeSessionId={query.get('session_id')!} />
    if (route === 'apply') {
      if (!authReady) return <section className="utility-page"><div className="container narrow-shell"><p>Loading...</p></div></section>
      return email ? <ApplicationPage email={email} /> : <AuthPage onAuthed={setEmail} reason="apply" />
    }
    if (route === 'login') {
      if (!authReady) return <section className="utility-page"><div className="container narrow-shell"><p>Loading...</p></div></section>
      if (email) return null
      return <AuthPage onAuthed={setEmail} />
    }
    if (route === 'dashboard') {
      if (!authReady) return <section className="utility-page"><div className="container narrow-shell"><p>Loading...</p></div></section>
      return email ? <CandidateDashboardPage email={email} /> : <AuthPage onAuthed={setEmail} reason="dashboard" />
    }
    if (route === 'status') return <StatusPage />
    if (route === 'results') return <ResultsPage />
    if (route === 'complaints') return <ComplaintsPage />
    if (route === 'invigilators') return <InvigilatorPage />
    if (route === 'payment') return <PaymentPage />
    if (route === 'test') {
      if (!authReady) return <section className="utility-page"><div className="container narrow-shell"><p>Loading...</p></div></section>
      return email ? <OnlineTestPage /> : <AuthPage onAuthed={setEmail} reason="test" />
    }
    return <HomePage />
  }

  return (
    <>
      <Header email={email} onSignOut={signOut} />
      <main><Suspense fallback={<section className="utility-page"><div className="container narrow-shell"><p>Loading portal...</p></div></section>}>{content()}</Suspense></main>
      <Footer />
      <AnnouncementPopup />
      <WhatsAppButton />
    </>
  )
}
