import { useEffect, useId, useState } from 'react'
import { api, query } from '../../lib/api.js'
import { Button } from './Button.jsx'
import { ErrorNote } from './Modal.jsx'

export const inputClass =
  'min-h-11 w-full rounded-lg border border-line bg-page px-3 text-base text-white transition-colors placeholder:text-muted hover:border-muted sm:text-sm'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const daysText = (days) => (days.length === 7 ? 'Every day' : [...days].sort().map((d) => WEEKDAYS[d]).join(', '))

function DaysInput({ value, onChange, ...rest }) {
  const toggle = (d) => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d].sort())
  return (
    <div role="group" className="flex flex-wrap gap-2" {...rest}>
      {WEEKDAYS.map((name, d) => (
        <button
          key={name}
          type="button"
          aria-pressed={value.includes(d)}
          onClick={() => toggle(d)}
          className={`min-h-11 min-w-12 rounded-lg border px-2 text-sm transition-colors ${value.includes(d) ? 'border-accent bg-accent font-bold text-on-accent' : 'border-line hover:bg-raised'}`}
        >
          {name}
        </button>
      ))}
    </div>
  )
}

export function MemberPicker({ value, onChange, initialName = '', ...rest }) {
  const [term, setTerm] = useState(initialName)
  const [found, setFound] = useState(null)
  useEffect(() => {
    if (value || term.trim().length < 2) { setFound(null); return }
    const stop = new AbortController()
    const timer = setTimeout(() => {
      api(`members/?${query({ search: term.trim(), status: 'current', page_size: 6 })}`, { signal: stop.signal })
        .then((r) => setFound(r.results)).catch(() => {})
    }, 250)
    return () => { clearTimeout(timer); stop.abort() }
  }, [term, value])
  return (
    <div>
      <input
        {...rest}
        type="search"
        autoComplete="off"
        placeholder="Type a name, email or phone"
        value={term}
        onChange={(e) => { setTerm(e.target.value); if (value) onChange('', null) }}
        className={inputClass}
      />
      {found && (
        <ul className="mt-2 rounded-lg border border-line p-1">
          {found.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => { setTerm(m.name); setFound(null); onChange(m.id, m) }}
                className="flex min-h-11 w-full flex-wrap items-center justify-between gap-x-4 rounded px-3 text-left text-sm hover:bg-raised"
              >
                {m.name}<span className="text-muted">{m.email || m.phone || m.plan_name}</span>
              </button>
            </li>
          ))}
          {!found.length && <li className="px-3 py-2 text-sm text-muted">No current member matches.</li>}
        </ul>
      )}
    </div>
  )
}

function useOptions(field) {
  const [options, setOptions] = useState(field.options ?? [])
  useEffect(() => {
    if (!field.from) return
    const stop = new AbortController()
    api(`${field.from}/?${query({ page_size: 200, ...field.params })}`, { signal: stop.signal })
      .then((r) => setOptions(r.results.map((o) => [o.id, o.label ?? o.name]))).catch(() => {})
    return () => stop.abort()
  }, [field.from])
  return options
}

function Control({ field, value, set, ...rest }) {
  const options = useOptions(field)
  const onChange = (e) => set(e.target.value)
  switch (field.type) {
    case 'days': return <DaysInput {...rest} value={value || []} onChange={set} />
    case 'member': return <MemberPicker {...rest} value={value} onChange={set} initialName={field.initialName} />
    case 'textarea': return <textarea {...rest} rows={field.rows ?? 5} value={value} onChange={onChange} placeholder={field.placeholder} className={`${inputClass} py-2`} />
    case 'select': return (
      <select {...rest} value={value} onChange={onChange} className={inputClass}>
        {(!field.required || value === '') && <option value="">{field.blank ?? (field.required ? 'Choose one' : 'None')}</option>}
        {options.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    )
    default: return (
      <input {...rest} type={field.type ?? 'text'} value={value} onChange={onChange} min={field.min} max={field.max} step={field.step}
        maxLength={field.maxLength} autoComplete={field.autoComplete ?? 'off'} placeholder={field.placeholder} className={inputClass} />
    )
  }
}

const NULLABLE = new Set(['select', 'date'])

// What the form sends: an empty date or choice becomes null.
export function toData(fields, form) {
  const data = {}
  for (const f of fields) {
    const value = form[f.name]
    if (value === '' && f.omitEmpty) continue
    data[f.name] = value === '' && NULLABLE.has(f.type) && !f.blank ? null : value
  }
  return data
}

export function Fields({ fields, form, errors, set }) {
  const id = useId()
  return (
    <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
      {fields.map((f) => {
        const problem = errors?.[f.name]
        const key = `${id}-${f.name}`
        return (
          <div key={f.name} className={f.full ? 'sm:col-span-2' : ''}>
            <label id={`${key}-label`} htmlFor={key} className="mb-1.5 block text-sm font-semibold">
              {f.label}{!f.required && !f.blank && <span className="font-normal text-muted"> (optional)</span>}
            </label>
            <Control
              field={f}
              value={form[f.name]}
              set={(value, record) => set(f.name, value, record)}
              id={key}
              aria-labelledby={f.type === 'days' ? `${key}-label` : undefined}
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem || f.help ? `${key}-note` : undefined}
            />
            {(problem || f.help) && <p id={`${key}-note`} className={`mt-1.5 text-sm ${problem ? 'text-chart-pink' : 'text-muted'}`}>{problem ?? f.help}</p>}
          </div>
        )
      })}
    </div>
  )
}

// Draws a form from a list of field descriptions and shows Django's messages beside each field.
export function Form({ fields, values, onSubmit, onCancel, submitLabel = 'Save', onField }) {
  const [form, setForm] = useState(() => Object.fromEntries(fields.map((f) => [f.name, values?.[f.name] ?? f.value ?? ''])))
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await onSubmit(toData(fields, form))
    } catch (failure) {
      setError(failure)
    }
    setBusy(false)
  }

  return (
    <form onSubmit={submit} noValidate>
      <Fields fields={fields} form={form} errors={error?.fields} set={(name, value, record) => setForm((old) => ({ ...old, [name]: value, ...onField?.(name, value, record, old) }))} />
      <div className="mt-5"><ErrorNote>{error?.message}</ErrorNote></div>
      <div className="mt-5 flex flex-wrap justify-end gap-3">
        {onCancel && <Button quiet onClick={onCancel}>Cancel</Button>}
        <Button type="submit" disabled={busy}>{submitLabel}</Button>
      </div>
    </form>
  )
}
