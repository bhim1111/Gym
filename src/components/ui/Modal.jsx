import { useEffect, useId, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Button, IconButton } from './Button.jsx'

// The native dialog keeps focus inside and returns it to the opener.
export function Modal({ title, onClose, children, wide }) {
  const ref = useRef(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); onClose() } }}
      className={`m-auto max-h-[92dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-card border border-line bg-card p-6 text-white backdrop:bg-black/60 ${wide ? 'max-w-3xl' : 'max-w-xl'}`}
    >
      <div className="mb-5 flex items-start justify-between gap-4">
        <h2 id={id} className="text-xl font-bold leading-snug">{title}</h2>
        <IconButton label="Close" onClick={onClose} className="-mr-2 -mt-2"><X size={20} strokeWidth={1.75} aria-hidden="true" /></IconButton>
      </div>
      {children}
    </dialog>
  )
}

export function ErrorNote({ children }) {
  return children ? <p role="alert" className="rounded-lg border border-chart-pink/60 px-4 py-3 text-sm text-chart-pink">{children}</p> : null
}

export function Confirm({ title, body, confirmLabel, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const confirm = async () => {
    setBusy(true)
    try { await onConfirm() } catch (e) { setError(e.message); setBusy(false) }
  }
  return (
    <Modal title={title} onClose={onClose}>
      <p className="mb-5 text-muted">{body}</p>
      <ErrorNote>{error}</ErrorNote>
      <div className="mt-5 flex flex-wrap justify-end gap-3">
        <Button quiet onClick={onClose}>Cancel</Button>
        <Button onClick={confirm} disabled={busy}>{confirmLabel}</Button>
      </div>
    </Modal>
  )
}
