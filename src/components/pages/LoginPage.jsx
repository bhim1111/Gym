import { useRef, useState } from 'react'
import { ArrowRight, CreditCard, Dumbbell, Eye, EyeOff, LoaderCircle, Lock, Mail, Users } from 'lucide-react'
import athlete from '../../assets/athlete.webp'
import { api } from '../../lib/api.js'
import { Button } from '../ui/Button.jsx'
import { inputClass } from '../ui/Form.jsx'
import { ErrorNote } from '../ui/Modal.jsx'
import { Logo } from '../layout/Logo.jsx'

const POINTS = [[Users, 'Members and renewals'], [Dumbbell, 'Classes and personal training'], [CreditCard, 'Billing, stock and payroll']]

export function LoginPage({ onSignIn }) {
  const [form, setForm] = useState({ username: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [visible, setVisible] = useState(false)
  const [capsLock, setCapsLock] = useState(false)
  const password = useRef(null)
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value })
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      onSignIn(await api('login/', { method: 'POST', data: form }))
    } catch (failure) {
      setError(failure.message)
      setBusy(false)
      password.current?.select()
    }
  }
  const icon = 'pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted'

  return (
    <main className="brand-theme grid bg-page min-h-dvh grid-rows-[auto_1fr] lg:grid-rows-1 lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]">
      <section aria-label="About the app" className="relative h-52 overflow-hidden bg-[#1a1b1f] text-[#fff] sm:h-64 lg:h-auto">
        {/* The photo is cut to the same slant as the red, so it never runs under the text. */}
        <div aria-hidden="true" className="absolute inset-y-0 left-[52%] right-0 bg-brand [clip-path:polygon(26%_0,100%_0,100%_100%,0_100%)] lg:left-[43%]">
          <img src={athlete} alt="" className="absolute bottom-0 left-1/2 h-[92%] w-auto max-w-none -translate-x-1/2 lg:h-[68%]" />
        </div>
        <div className="relative flex h-full max-w-[52%] flex-col justify-center p-6 sm:p-10 lg:max-w-[43%] lg:pr-4 xl:p-14 xl:pr-4">
          <span aria-hidden="true" className="mb-4 hidden h-1.5 w-14 -skew-x-[24deg] bg-brand sm:block" />
          <p className="text-balance text-xl font-extrabold leading-tight sm:text-3xl xl:text-5xl">Run your gym from one place.</p>
          <ul className="mt-8 hidden space-y-4 lg:block">
            {POINTS.map(([Icon, text]) => (
              <li key={text} className="flex items-center gap-3 text-sm">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand"><Icon size={18} strokeWidth={2} aria-hidden="true" /></span>{text}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="grid justify-items-center px-6 lg:items-center py-10 sm:px-10">
        <div className="fade-up w-full max-w-sm">
          <Logo className="w-56 text-brand" />
          <h1 className="mt-9 text-3xl font-extrabold">Welcome back</h1>
          <p className="mt-2 text-muted">Sign in to open your gym.</p>
          <form onSubmit={submit} className="mt-8 space-y-5">
            <div>
              <label htmlFor="username" className="mb-1.5 block text-sm font-semibold">Email or username</label>
              <div className="relative">
                <Mail size={18} strokeWidth={1.75} aria-hidden="true" className={icon} />
                <input id="username" autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false} required value={form.username} onChange={set('username')} className={`${inputClass} h-12 pl-11`} />
              </div>
            </div>
            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-semibold">Password</label>
              <div className="relative">
                <Lock size={18} strokeWidth={1.75} aria-hidden="true" className={icon} />
                <input
                  ref={password} id="password" type={visible ? 'text' : 'password'} autoComplete="current-password" required value={form.password} onChange={set('password')}
                  onKeyUp={(e) => setCapsLock(Boolean(e.getModifierState?.('CapsLock')))} aria-describedby={capsLock ? 'caps' : undefined} className={`${inputClass} h-12 pl-11 pr-12`}
                />
                <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)} className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-lg text-muted transition-colors hover:text-white">
                  {visible ? <EyeOff size={18} strokeWidth={1.75} aria-hidden="true" /> : <Eye size={18} strokeWidth={1.75} aria-hidden="true" />}
                </button>
              </div>
              {capsLock && <p id="caps" className="mt-1.5 text-sm text-chart-yellow">Caps Lock is on.</p>}
            </div>
            <ErrorNote>{error}</ErrorNote>
            <Button type="submit" disabled={busy} className="h-12 w-full">
              {busy ? <><LoaderCircle size={18} aria-hidden="true" className="animate-spin" />Signing in…</> : <>Sign in<ArrowRight size={18} strokeWidth={2} aria-hidden="true" /></>}
            </Button>
          </form>
          <p className="mt-8 border-t border-line pt-5 text-sm text-muted">Forgot your password? Ask your gym owner to set a new one.</p>
        </div>
      </section>
    </main>
  )
}
