import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { Button } from './Button.jsx'
import { Fields, toData } from './Form.jsx'
import { ErrorNote } from './Modal.jsx'

const starting = (steps, values) => Object.fromEntries(steps.flatMap((s) => s.fields).map((f) => [f.name, values?.[f.name] ?? f.value ?? '']))

/* A long form in short steps: [{ title, fields, note(form) }]. A field with when(form) shows only when that is true.
   Required fields are checked before moving on. A message from Django opens the step it belongs to. */
export function StepForm({ steps, values, onSubmit, onCancel, onField, submitLabel }) {
  const [form, setForm] = useState(() => starting(steps, values))
  const [index, setIndex] = useState(0)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const body = useRef(null)
  const moved = useRef(false)
  const step = steps[index]
  const last = index === steps.length - 1
  const shown = (s) => s.fields.filter((f) => !f.when || f.when(form))
  const missing = (s) => Object.fromEntries(shown(s).filter((f) => f.required && String(form[f.name]).trim() === '').map((f) => [f.name, 'Fill this in.']))

  // The dialog places focus the first time. After that, each step starts at its first field.
  useEffect(() => {
    if (moved.current) body.current.querySelector('[aria-invalid], input, select, textarea')?.focus()
  }, [index, error])

  const go = (to) => { moved.current = true; setError(null); setIndex(to) }
  const next = async (e) => {
    e.preventDefault()
    const empty = missing(step)
    if (Object.keys(empty).length) { moved.current = true; setError({ fields: empty }); return }
    if (!last) { go(index + 1); return }
    setBusy(true)
    setError(null)
    try {
      await onSubmit(toData(steps.flatMap(shown), form))
    } catch (failure) {
      const at = steps.findIndex((s) => s.fields.some((f) => failure.fields?.[f.name]))
      moved.current = true
      if (at >= 0) setIndex(at)
      const known = steps.flatMap((s) => s.fields.map((f) => f.name))
      const other = Object.entries(failure.fields ?? {}).filter(([name]) => !known.includes(name)).map(([, text]) => text)
      setError({ message: other[0] ?? failure.message, fields: failure.fields })
    }
    setBusy(false)
  }

  return (
    <form onSubmit={next} noValidate>
      <ol className="mb-6 grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s, i) => (
          <li key={s.title} aria-current={i === index ? 'step' : undefined}>
            <button type="button" disabled={i >= index} onClick={() => go(i)} className="w-full rounded text-left disabled:cursor-default">
              <span className={`block h-1.5 rounded-full transition-colors ${i <= index ? 'bg-accent' : 'bg-line'}`} />
              <span className={`mt-2 flex items-center gap-1.5 text-xs sm:text-sm ${i === index ? 'font-bold text-white' : 'text-muted'}`}>
                {i < index ? <Check size={14} strokeWidth={2.5} aria-hidden="true" className="shrink-0 text-accent" /> : <span aria-hidden="true">{i + 1}.</span>}
                {s.title}{i < index && <span className="sr-only">, done, go back to change</span>}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <div ref={body} key={index} className="fade-up">
        <Fields fields={shown(step)} form={form} errors={error?.fields} set={(name, value, record) => setForm((old) => ({ ...old, [name]: value, ...onField?.(name, value, record, old) }))} />
        {step.note?.(form)}
      </div>
      <div className="mt-5"><ErrorNote>{error?.message}</ErrorNote></div>
      <div className="mt-5 flex flex-wrap justify-between gap-3">
        {index ? <Button quiet onClick={() => go(index - 1)}><ArrowLeft size={18} strokeWidth={2} aria-hidden="true" />Back</Button> : <Button quiet onClick={onCancel}>Cancel</Button>}
        <Button type="submit" disabled={busy}>{last ? submitLabel : <>Next<ArrowRight size={18} strokeWidth={2} aria-hidden="true" /></>}</Button>
      </div>
    </form>
  )
}
