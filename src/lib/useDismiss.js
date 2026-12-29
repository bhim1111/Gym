import { useEffect, useRef } from 'react'

// Closes a popover on Escape or on a click outside the returned ref.
export function useDismiss(open, close) {
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e) => !ref.current?.contains(e.target) && close()
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      close()
      ref.current?.querySelector('[aria-expanded]')?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, close])
  return ref
}
