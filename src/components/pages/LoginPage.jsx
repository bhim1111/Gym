import { useState } from 'react'
import { api } from '../../lib/api.js'
import { Button } from '../ui/Button.jsx'
import { inputClass } from '../ui/Form.jsx'
import { ErrorNote } from '../ui/Modal.jsx'
import { Logo } from '../layout/Logo.jsx'
import { brand } from '../../data/mockData.js'

export function LoginPage({ onSignIn }) {
  const [form, setForm] = useState({ username: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value })
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      onSignIn(await api('login/', { method: 'POST', data: form }))
    } catch (failure) {
      setError(failure.message)
      setBusy(false)
    }
  }
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-md rounded-card bg-card p-6 sm:p-8">
        <Logo name={brand.name} tagline={brand.suffix} />
        <h1 className="mt-8 text-2xl font-extrabold">Sign in</h1>
        <form onSubmit={submit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="username" className="mb-1.5 block text-sm font-semibold">Email or username</label>
            <input id="username" autoComplete="username" autoCapitalize="none" required value={form.username} onChange={set('username')} className={inputClass} />
          </div>
          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-semibold">Password</label>
            <input id="password" type="password" autoComplete="current-password" required value={form.password} onChange={set('password')} className={inputClass} />
          </div>
          <ErrorNote>{error}</ErrorNote>
          <Button type="submit" disabled={busy} className="w-full">Sign in</Button>
        </form>
        <p className="mt-5 text-sm text-muted">Forgot your password? Ask your gym owner to set a new one.</p>
      </div>
    </main>
  )
}
