import { useCallback, useEffect, useState } from 'react'
import { Bell, ChevronDown, LogOut, Menu, Search, Settings, User } from 'lucide-react'
import { navItems, sampleAlerts } from '../../data/mockData.js'
import { isSample, useSession } from '../../data/Session.jsx'
import { api, query as toQuery } from '../../lib/api.js'
import { useDismiss } from '../../lib/useDismiss.js'
import { IconButton } from '../ui/Button.jsx'

const popover = 'fade-up absolute top-full z-20 mt-2 rounded-card border border-line bg-card p-2'
const row = 'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm transition-colors hover:bg-raised'

function SearchField({ onNavigate }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, useCallback(() => setOpen(false), []))
  const { is } = useSession()
  const [members, setMembers] = useState([])
  const term = query.trim().toLowerCase()
  const pages = term ? navItems.filter((n) => is(...n.roles) && n.label.toLowerCase().includes(term)) : []
  const results = [
    ...pages.map((n) => ({ ...n, page: n.label })),
    ...members.map((m) => ({ key: m.id, label: m.name, icon: User, page: 'Members', params: { search: m.name, status: '' } })),
  ]
  const go = ({ page, params }) => { onNavigate(page, params); setQuery(''); setOpen(false) }

  useEffect(() => {
    setMembers([])
    if (isSample || term.length < 2) return
    const stop = new AbortController()
    const timer = setTimeout(() => {
      api(`members/?${toQuery({ search: term, page_size: 5 })}`, { signal: stop.signal }).then((r) => setMembers(r.results)).catch(() => {})
    }, 250)
    return () => { clearTimeout(timer); stop.abort() }
  }, [term])

  return (
    <form
      ref={ref}
      role="search"
      onSubmit={(e) => { e.preventDefault(); if (results[0]) go(results[0]) }}
      className="relative order-last min-w-0 basis-full sm:order-none sm:max-w-md sm:flex-1 sm:basis-0"
    >
      <Search size={18} strokeWidth={1.75} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
      <input
        type="search"
        aria-label="Search pages and members"
        placeholder="Find something here..."
        value={query}
        onChange={(e) => { setQuery(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)}
        className="h-11 w-full rounded-full border border-transparent bg-card pl-11 pr-4 text-base text-white transition-colors placeholder:text-muted hover:border-line sm:text-sm"
      />
      {open && term && (
        <div className={`${popover} inset-x-0`}>
          {results.map((r) => (
            <button key={r.key ?? r.label} type="button" className={row} onClick={() => go(r)}>
              <r.icon size={18} strokeWidth={1.75} aria-hidden="true" /> {r.label}
            </button>
          ))}
          <p role="status" className={results.length ? 'sr-only' : 'px-3 py-2 text-sm text-muted'}>
            {results.length ? `${results.length} results` : `Nothing matches “${query.trim()}”.`}
          </p>
        </div>
      )}
    </form>
  )
}

function Notifications({ onNavigate, page }) {
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(false)
  const [alerts, setAlerts] = useState(isSample ? sampleAlerts : [])
  const unread = !seen && alerts.length > 0
  // Checked again on every page change, so finished work drops off the list.
  useEffect(() => {
    if (!isSample) api('alerts/').then(setAlerts).catch(() => {})
  }, [page])
  const ref = useDismiss(open, useCallback(() => setOpen(false), []))
  return (
    <div ref={ref} className="sm:relative">
      <IconButton
        label={unread ? `Notifications, ${alerts.length} unread` : 'Notifications'}
        aria-expanded={open}
        onClick={() => { setOpen(!open); setSeen(true) }}
      >
        <Bell size={20} strokeWidth={1.75} aria-hidden="true" />
        {unread && <span className="absolute right-2.5 top-2.5 size-2.5 rounded-full border-2 border-page bg-accent" />}
      </IconButton>
      {open && (
        <div className={`${popover} inset-x-4 sm:inset-x-auto sm:right-0 sm:w-80`}>
          <h2 className="px-3 py-2 text-sm font-bold">Notifications</h2>
          <ul>
            {alerts.map((a) => (
              <li key={a.id}>
                <button type="button" className={row} onClick={() => { setOpen(false); onNavigate(a.page, a.params) }}>{a.title}</button>
              </li>
            ))}
            {!alerts.length && <li className="px-3 py-3 text-sm text-muted">Nothing needs your attention.</li>}
          </ul>
        </div>
      )}
    </div>
  )
}

function Profile({ onNavigate, onLogOut }) {
  const { user } = useSession()
  const initials = user.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, useCallback(() => setOpen(false), []))
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${user.name}, ${user.roleLabel}, account menu`}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 items-center gap-3 rounded-full p-1 transition-colors hover:bg-raised lg:pr-3"
      >
        <span aria-hidden="true" className="grid size-10 place-items-center rounded-full bg-chart-pink text-sm font-bold text-on-accent">{initials}</span>
        <span className="hidden text-left lg:block">
          <span className="block text-sm font-bold leading-tight">{user.name}</span>
          <span className="block text-xs text-muted">{user.roleLabel}</span>
        </span>
        <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" className={`hidden text-muted transition-transform lg:block ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className={`${popover} right-0 w-56`}>
          <p className="px-3 py-2 text-sm lg:hidden">
            <span className="block font-bold">{user.name}</span>
            <span className="text-muted">{user.roleLabel}</span>
          </p>
          <button type="button" className={row} onClick={() => { setOpen(false); onNavigate('Settings') }}>
            <Settings size={18} strokeWidth={1.75} aria-hidden="true" /> Settings
          </button>
          <button type="button" className={row} onClick={() => { setOpen(false); onLogOut() }}>
            <LogOut size={18} strokeWidth={1.75} aria-hidden="true" /> Log Out
          </button>
        </div>
      )}
    </div>
  )
}

export function Topbar({ page, onMenu, onNavigate, onLogOut }) {
  return (
    <header className="relative z-10 flex flex-wrap items-center gap-x-2 gap-y-3 px-4 py-5 md:px-8 md:py-6">
      <IconButton label="Open menu" onClick={onMenu} className="-ml-2 md:hidden">
        <Menu size={22} strokeWidth={1.75} aria-hidden="true" />
      </IconButton>
      <SearchField onNavigate={onNavigate} />
      <div className="ml-auto flex items-center sm:gap-2">
        <Notifications page={page} onNavigate={onNavigate} />
        <Profile onNavigate={onNavigate} onLogOut={onLogOut} />
      </div>
    </header>
  )
}
