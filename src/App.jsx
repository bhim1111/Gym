import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, CreditCard, Dumbbell, Info, UserPlus } from 'lucide-react'
import { DashboardProvider, useDashboard, useDashboardData } from './data/DashboardData.jsx'
import { isSample, SessionProvider, useSession } from './data/Session.jsx'
import { navItems } from './data/mockData.js'
import { Sidebar } from './components/layout/Sidebar.jsx'
import { Topbar } from './components/layout/Topbar.jsx'
import { Button } from './components/ui/Button.jsx'
import { Card } from './components/ui/Card.jsx'
import { HeroBanner } from './components/dashboard/HeroBanner.jsx'
import { KpiCard } from './components/dashboard/KpiCard.jsx'
import { MemberActivity } from './components/dashboard/MemberActivity.jsx'
import { MemberSatisfaction } from './components/dashboard/MemberSatisfaction.jsx'
import { MembershipReport } from './components/dashboard/MembershipReport.jsx'
import { MembershipTarget } from './components/dashboard/MembershipTarget.jsx'
import { Statistics } from './components/dashboard/Statistics.jsx'
import { BillingPage } from './components/pages/BillingPage.jsx'
import { HrPage } from './components/pages/HrPage.jsx'
import { InventoryPage } from './components/pages/InventoryPage.jsx'
import { LoginPage } from './components/pages/LoginPage.jsx'
import { MembersPage } from './components/pages/MembersPage.jsx'
import { ReportsPage } from './components/pages/ReportsPage.jsx'
import { SettingsPage } from './components/pages/SettingsPage.jsx'
import { TrainingPage } from './components/pages/TrainingPage.jsx'

const split = 'grid gap-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]'

const QUICK = [
  { label: 'New membership', icon: UserPlus, page: 'Members', params: { action: 'add' } },
  { label: 'Take payment', icon: CreditCard, page: 'Billing', params: { action: 'pay' } },
  { label: 'New personal training', icon: Dumbbell, page: 'Training', params: { tab: 'Personal training', action: 'add' } },
]

function QuickActions({ navigate }) {
  return (
    <nav aria-label="Quick actions" className="grid gap-3 sm:grid-cols-3 md:gap-6">
      {QUICK.map(({ label, icon: Icon, page, params }) => (
        <button key={label} type="button" onClick={() => navigate(page, params)} className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-card px-4 text-left text-sm font-bold transition-colors hover:border-accent hover:bg-raised">
          <Icon size={20} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-accent" />{label}
        </button>
      ))}
    </nav>
  )
}

function Dashboard({ navigate }) {
  const { kpis, finance } = useDashboard()
  const { is, readOnly } = useSession()
  return (
    <div className="space-y-6">
      <div className={split}>
        <HeroBanner navigate={navigate} />
        <MemberActivity />
      </div>
      {is('owner', 'manager', 'reception') && !readOnly && !isSample && <QuickActions navigate={navigate} />}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {kpis.map((kpi, i) => (
          <KpiCard key={kpi.title} {...kpi} className={i === 2 ? 'md:col-span-2 lg:col-span-1' : ''} />
        ))}
      </div>
      <div className={split}>
        <MembershipReport />
        <MembershipTarget />
      </div>
      <div className={finance ? split : ''}>
        {finance && <Statistics />}
        <MemberSatisfaction />
      </div>
      {isSample && <p className="text-sm text-muted">Sample data for design preview.</p>}
    </div>
  )
}

function DashboardPage({ navigate }) {
  const { data, error, reload } = useDashboardData()
  if (data) return <DashboardProvider value={data}><Dashboard navigate={navigate} /></DashboardProvider>
  return (
    <Card className="grid min-h-96 place-items-center text-center">
      {error ? (
        <div role="alert">
          <h1 className="text-2xl font-bold">The dashboard could not load</h1>
          <p className="mb-6 mt-2 text-muted">Check that Django and PostgreSQL are running, then try again.</p>
          <Button onClick={reload}>Try Again</Button>
        </div>
      ) : (
        <p role="status" className="text-muted">Loading dashboard…</p>
      )}
    </Card>
  )
}

const PAGES = {
  Dashboard: DashboardPage,
  Members: MembersPage,
  Training: TrainingPage,
  Billing: BillingPage,
  Inventory: InventoryPage,
  'HR & Payroll': HrPage,
  Reports: ReportsPage,
  Settings: SettingsPage,
}
const slug = (page) => page.toLowerCase().replace(/[^a-z]+/g, '-')
const pageFromHash = () => Object.keys(PAGES).find((p) => `#${slug(p)}` === window.location.hash) ?? 'Dashboard'

function NeedsServer({ page, onBack }) {
  return (
    <Card className="fade-up grid min-h-96 place-items-center text-center">
      <div>
        <h1 className="text-2xl font-bold">{page}</h1>
        <p className="mb-6 mt-2 text-muted">This page works when the app runs with Django.</p>
        <Button onClick={onBack}><ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" /> Back to Dashboard</Button>
      </div>
    </Card>
  )
}

function Shell() {
  const { is, readOnly, signOut } = useSession()
  const [route, setRoute] = useState(() => ({ page: pageFromHash(), params: {}, visit: 0 }))
  const [menuOpen, setMenuOpen] = useState(false)
  const [toast, setToast] = useState(null)
  const closeMenu = useCallback(() => setMenuOpen(false), [])
  const notify = useCallback((text) => setToast({ text }), [])
  const navigate = useCallback((page, params = {}) => {
    window.history.pushState(null, '', `#${slug(page)}`)
    setRoute((old) => ({ page, params, visit: old.visit + 1 }))
  }, [])
  const logOut = () => (isSample ? notify('There is no account to log out of in this sample.') : signOut().catch((e) => notify(e.message)))

  useEffect(() => {
    const onPop = () => setRoute((old) => ({ page: pageFromHash(), params: {}, visit: old.visit + 1 }))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route])

  const allowed = is(...navItems.find((n) => n.label === route.page).roles)
  const page = allowed ? route.page : 'Dashboard'
  const Page = PAGES[page]

  return (
    <>
      <Sidebar page={page} onNavigate={navigate} open={menuOpen} onClose={closeMenu} notify={notify} onLogOut={logOut} />
      <div className="md:pl-20 xl:pl-60" inert={menuOpen}>
        <Topbar page={page} onMenu={() => setMenuOpen(true)} onNavigate={navigate} onLogOut={logOut} />
        <main className="mx-auto max-w-[1600px] px-4 pb-8 md:px-8">
          {readOnly && <p className="mb-6 rounded-card border border-chart-yellow/60 px-4 py-3 text-sm text-chart-yellow">Your subscription has ended, so nothing can be changed. Contact your software provider to renew.</p>}
          {isSample && page !== 'Dashboard'
            ? <NeedsServer page={page} onBack={() => navigate('Dashboard')} />
            : <Page key={route.visit} notify={notify} navigate={navigate} params={route.params} />}
        </main>
      </div>
      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-6 z-50 flex justify-center">
        {toast && (
          <p className="fade-up flex items-center gap-3 rounded-lg border border-line bg-raised px-4 py-3 text-sm">
            <Info size={18} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-accent" /> {toast.text}
          </p>
        )}
      </div>
    </>
  )
}

const Centered = ({ children }) => <main className="grid min-h-dvh place-items-center p-4 text-center">{children}</main>

export default function App() {
  return (
    <SessionProvider
      loading={<Centered><p role="status" className="text-muted">Loading…</p></Centered>}
      failed={(retry) => (
        <Centered>
          <div role="alert">
            <h1 className="text-2xl font-bold">The server could not be reached</h1>
            <p className="mb-6 mt-2 text-muted">Check your connection, then try again.</p>
            <Button onClick={retry}>Try Again</Button>
          </div>
        </Centered>
      )}
      signedOut={(signIn) => <LoginPage onSignIn={signIn} />}
    >
      <Shell />
    </SessionProvider>
  )
}
