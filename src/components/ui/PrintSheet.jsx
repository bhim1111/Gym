import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Logo } from '../layout/Logo.jsx'
import { useSession } from '../../data/Session.jsx'

/* One paper form: opens the print window, then calls onClose. Empty values print as a line to write on.
   sections: [{ title, rows: [[label, value, wide]] }] */
export function PrintSheet({ title, number, sections, declaration, signatures, onClose }) {
  const { gym } = useSession()
  useEffect(() => {
    window.addEventListener('afterprint', onClose, { once: true })
    const timer = setTimeout(() => window.print(), 100)
    return () => { clearTimeout(timer); window.removeEventListener('afterprint', onClose) }
  }, [onClose])
  return createPortal(
    <div className="print-sheet">
      <header>
        <div>
          <Logo className="logo" />
          <p className="gym">{gym.name}</p>
          <p>{[gym.tagline, gym.address, gym.phone, gym.email].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="title"><p className="gym">{title}</p>{number && <p>{number}</p>}</div>
      </header>
      {sections.map((s) => (
        <section key={s.title}>
          <h2>{s.title}</h2>
          <dl>{s.rows.map(([label, value, wide]) => <div key={label} className={wide ? 'wide' : ''}><dt>{label}</dt><dd>{value || '\u00a0'}</dd></div>)}</dl>
        </section>
      ))}
      <p className="declaration">{declaration}</p>
      <footer>{signatures.map((s) => <div key={s}>{s}</div>)}</footer>
    </div>,
    document.body,
  )
}
