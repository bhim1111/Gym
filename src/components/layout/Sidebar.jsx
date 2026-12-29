import { useEffect, useRef } from 'react'
import { Crown, LogOut, X } from 'lucide-react'
import { useSession } from '../../data/Session.jsx'
import { navItems } from '../../data/mockData.js'
import { Button, IconButton } from '../ui/Button.jsx'
import { Logo } from './Logo.jsx'

// Labels stay in the accessibility tree while the tablet rail shows icons only.
const railLabel = 'md:sr-only xl:not-sr-only'

const PERIOD = 30 // days shown on the progress bar

function UpgradeCard({ onUpgrade }) {
  const { subscription: { plan, daysLeft } } = useSession()
  if (daysLeft === null) return null
  const usedDays = PERIOD - Math.min(daysLeft, PERIOD)
  return (
    <>
      <div className="rounded-card bg-raised p-4 md:hidden xl:block">
        <div className="flex items-center justify-between">
          <p className="font-bold">{plan}</p>
          <span className="inline-flex items-center gap-1 rounded-md bg-accent px-2 py-0.5 text-xs font-bold text-on-accent">
            <Crown size={12} strokeWidth={2} aria-hidden="true" /> PRO
          </span>
        </div>
        <p className="mt-1 text-sm text-white">{daysLeft} days left</p>
        <div
          role="progressbar"
          aria-label="Plan period used"
          aria-valuemin={0}
          aria-valuemax={PERIOD}
          aria-valuenow={usedDays}
          aria-valuetext={`${usedDays} of ${PERIOD} days used`}
          className="mt-3 h-1.5 overflow-hidden rounded-full bg-line"
        >
          <div className="grow-x h-full rounded-full bg-accent" style={{ width: `${(usedDays / PERIOD) * 100}%` }} />
        </div>
        {daysLeft <= PERIOD && <p className="mt-1.5 text-xs text-[#b4b6be]">{usedDays} of {PERIOD} days used</p>}
        <Button className="mt-3 w-full px-3!" onClick={onUpgrade}>Upgrade Plan</Button>
      </div>
      <IconButton
        label={`Upgrade plan, ${daysLeft} days left`}
        onClick={onUpgrade}
        className="mx-auto hidden! bg-accent text-on-accent! hover:bg-accent-hover! md:grid! xl:hidden!"
      >
        <Crown size={20} strokeWidth={1.75} aria-hidden="true" />
      </IconButton>
    </>
  )
}

export function Sidebar({ page, onNavigate, open, onClose, notify, onLogOut }) {
  const { gym, is } = useSession()
  const panel = useRef(null)

  // The mobile drawer behaves as a modal: focus moves in, Tab stays, Escape closes.
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement
    const wide = window.matchMedia('(min-width: 768px)')
    const onWide = (e) => e.matches && onClose()
    const focusable = () => [...panel.current.querySelectorAll('button')].filter((b) => b.offsetParent)
    focusable()[0]?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
      if (e.key !== 'Tab') return
      const items = focusable()
      const edge = e.shiftKey ? items[0] : items.at(-1)
      if (document.activeElement === edge) {
        e.preventDefault()
        ;(e.shiftKey ? items.at(-1) : items[0]).focus()
      }
    }
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKey)
    wide.addEventListener('change', onWide)
    return () => {
      document.body.style.overflow = ''
      document.removeEventListener('keydown', onKey)
      wide.removeEventListener('change', onWide)
      previous?.focus()
    }
  }, [open, onClose])

  return (
    <>
      <div
        onClick={onClose}
        className={`fixed inset-0 z-30 bg-black/60 transition-opacity md:hidden ${open ? '' : 'pointer-events-none opacity-0'}`}
      />
      <aside
        ref={panel}
        role={open ? 'dialog' : undefined}
        aria-modal={open || undefined}
        aria-label="Sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col overflow-y-auto bg-card md:visible md:w-20 md:translate-x-0 xl:w-60 ${open ? 'transition-[translate]' : 'invisible -translate-x-full transition-[translate,visibility]'}`}
      >
        <div className="flex items-center justify-between px-5 py-6">
          <div className="min-w-0 md:mx-auto xl:mx-0">
            <Logo className="w-36 text-brand md:hidden xl:block" />
            <Logo mark className="hidden w-11 text-brand md:block xl:hidden" />
            <p className="mt-2 truncate text-xs text-muted md:sr-only xl:not-sr-only">{[gym.name, gym.tagline].filter(Boolean).join(', ')}</p>
          </div>
          <IconButton label="Close menu" onClick={onClose} className="md:hidden">
            <X size={20} strokeWidth={1.75} aria-hidden="true" />
          </IconButton>
        </div>

        <nav aria-label="Main" className="px-3">
          <ul className="space-y-1">
            {navItems.filter((n) => is(...n.roles)).map(({ label, icon: Icon }) => {
              const active = label === page
              return (
                <li key={label}>
                  <button
                    type="button"
                    title={label}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => { onNavigate(label); onClose() }}
                    className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-4 text-left text-sm transition-colors md:justify-center xl:justify-start ${
                      active ? 'bg-accent font-bold text-on-accent' : 'text-muted hover:bg-raised hover:text-white'
                    }`}
                  >
                    <Icon size={20} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
                    <span className={railLabel}>{label}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="mt-auto space-y-2 px-3 pb-5 pt-6">
          <UpgradeCard onUpgrade={() => notify('Contact your software provider to upgrade your plan.')} />
          <button
            type="button"
            title="Log Out"
            onClick={onLogOut}
            className="flex min-h-11 w-full items-center gap-3 rounded-lg px-4 text-sm text-muted transition-colors hover:bg-raised hover:text-white md:justify-center xl:justify-start"
          >
            <LogOut size={20} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
            <span className={railLabel}>Log Out</span>
          </button>
        </div>
      </aside>
    </>
  )
}
