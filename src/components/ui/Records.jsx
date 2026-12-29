import { useCallback, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { api, query } from '../../lib/api.js'
import { number } from '../../lib/format.js'
import { Button, IconButton } from './Button.jsx'
import { Form, inputClass } from './Form.jsx'
import { Confirm, ErrorNote, Modal } from './Modal.jsx'
import { Select } from './Select.jsx'

const PAGE_SIZE = 20

export function RowButton({ icon: Icon, ...rest }) {
  return <IconButton {...rest} className="size-10! text-muted! hover:text-white!"><Icon size={18} strokeWidth={1.75} aria-hidden="true" /></IconButton>
}

export function PageTitle({ title, text, children }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-extrabold leading-tight">{title}</h1>
        {text && <p className="mt-1 text-muted">{text}</p>}
      </div>
      {children}
    </div>
  )
}

/* One searchable, paged list with add, edit and delete dialogs.
   columns: { label, render(record) }, the first names the record. fields: see Form.
   locked(record): true hides edit and delete, 'edit' hides only edit.
   form({ record, onClose, onSaved }) replaces the built-in dialog. tools: extra buttons beside Add. startOpen: begin with the add dialog. */
export function Records({ path, noun, columns, fields, filters = [], initial = {}, searchable = true, canWrite, canDelete, notify, actions, addLabel, onSave, refreshKey, locked, form, tools, startOpen }) {
  const [params, setParams] = useState({ search: '', ...initial, page: 1 })
  const [state, setState] = useState({})
  const [tick, setTick] = useState(0)
  const [dialog, setDialog] = useState(startOpen && canWrite ? { kind: 'form' } : null)
  const reload = useCallback(() => setTick((n) => n + 1), [])

  useEffect(() => {
    const stop = new AbortController()
    const timer = setTimeout(async () => {
      try {
        setState({ data: await api(`${path}/?${query(params)}`, { signal: stop.signal }) })
      } catch (error) {
        if (error.name !== 'AbortError') setState({ error: error.message })
      }
    }, params.search ? 250 : 0)
    return () => { clearTimeout(timer); stop.abort() }
  }, [path, params, tick, refreshKey])

  const change = (part) => setParams((old) => ({ ...old, page: 1, ...part }))
  const save = async (values) => {
    const record = dialog.record
    await (onSave?.(values, record) ?? api(record ? `${path}/${record.id}/` : `${path}/`, { method: record ? 'PATCH' : 'POST', data: values }))
    setDialog(null)
    notify(record ? 'Changes saved.' : `${noun} added.`)
    reload()
  }
  const remove = async () => {
    await api(`${path}/${dialog.record.id}/`, { method: 'DELETE' })
    setDialog(null)
    notify(`${noun} deleted.`)
    // Deleting the only row on a later page would leave that page missing.
    if (rows.length === 1 && params.page > 1) change({ page: params.page - 1 })
    else reload()
  }

  const { data, error } = state
  const rows = data?.results ?? []
  const pages = Math.max(1, Math.ceil((data?.count ?? 0) / PAGE_SIZE))
  const hasActions = Boolean(actions || canWrite || canDelete)
  const buttons = (r) => (
    <>
      {actions?.(r, reload)}
      {canWrite && !locked?.(r) && <RowButton icon={Pencil} label={`Edit ${columns[0].text(r)}`} onClick={() => setDialog({ kind: 'form', record: r })} />}
      {canDelete && locked?.(r) !== true && <RowButton icon={Trash2} label={`Delete ${columns[0].text(r)}`} onClick={() => setDialog({ kind: 'delete', record: r })} />}
    </>
  )

  return (
    <section className="rounded-card bg-card p-4 md:p-6" aria-label={`${noun} list`}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {searchable && (
          <div className="relative min-w-0 flex-1 basis-56 sm:max-w-xs">
            <Search size={18} strokeWidth={1.75} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input type="search" aria-label={`Search ${noun.toLowerCase()} list`} placeholder="Search" value={params.search} onChange={(e) => change({ search: e.target.value })} className={`${inputClass} pl-10`} />
          </div>
        )}
        {filters.map((f) => (
          <Select key={f.name} label={f.label} value={params[f.name] ?? ''} onChange={(v) => change({ [f.name]: v })} options={[{ key: '', label: f.all }, ...f.options.map(([key, label]) => ({ key, label }))]} />
        ))}
        <div className="flex flex-wrap gap-3 sm:ml-auto">
          {tools}
          {canWrite !== false && (fields || form) && addLabel && <Button onClick={() => setDialog({ kind: 'form' })}><Plus size={18} strokeWidth={2} aria-hidden="true" />{addLabel}</Button>}
        </div>
      </div>

      <ErrorNote>{error}</ErrorNote>
      {!data && !error && <p role="status" className="py-10 text-center text-muted">Loading…</p>}
      {data && !rows.length && <p className="py-10 text-center text-muted">{params.search || filters.some((f) => params[f.name]) ? 'Nothing matches this search.' : 'Nothing here yet.'}</p>}

      {rows.length > 0 && (
        <>
          <ul className="divide-y divide-line md:hidden">
            {rows.map((r) => (
              <li key={r.id} className="py-4">
                <div className="font-bold">{columns[0].render(r)}</div>
                <dl className="mt-2 space-y-1 text-sm">
                  {columns.slice(1).map((c) => (
                    <div key={c.label} className="flex justify-between gap-4"><dt className="text-muted">{c.label}</dt><dd className="min-w-0 text-right">{c.render(r)}</dd></div>
                  ))}
                </dl>
                {hasActions && <div className="-ml-2 mt-2 flex flex-wrap">{buttons(r)}</div>}
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-muted">
                  {columns.map((c) => <th key={c.label} scope="col" className={`whitespace-nowrap py-2 pr-4 font-semibold ${c.end ? 'text-right' : ''}`}>{c.label}</th>)}
                  {hasActions && <th scope="col" className="py-2 text-right font-semibold">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-line/50 transition-colors last:border-0 hover:bg-raised/40">
                    {columns.map((c, i) => {
                      const Cell = i ? 'td' : 'th'
                      return <Cell key={c.label} scope={i ? undefined : 'row'} className={`py-2.5 pr-4 ${i ? '' : 'font-semibold'} ${c.end ? 'text-right tabular-nums' : ''}`}>{c.render(r)}</Cell>
                    })}
                    {hasActions && <td className="whitespace-nowrap py-1"><div className="flex justify-end">{buttons(r)}</div></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex items-center justify-between gap-4 text-sm text-muted">
            <p role="status">{number(data.count)} in total</p>
            {pages > 1 && (
              <div className="flex items-center gap-1">
                <IconButton label="Previous page" disabled={params.page <= 1} className="disabled:opacity-40" onClick={() => change({ page: params.page - 1 })}><ChevronLeft size={20} aria-hidden="true" /></IconButton>
                <span>Page {params.page} of {number(pages)}</span>
                <IconButton label="Next page" disabled={params.page >= pages} className="disabled:opacity-40" onClick={() => change({ page: params.page + 1 })}><ChevronRight size={20} aria-hidden="true" /></IconButton>
              </div>
            )}
          </div>
        </>
      )}

      {dialog?.kind === 'form' && form?.({ record: dialog.record, onClose: () => setDialog(null), onSaved: reload })}
      {dialog?.kind === 'form' && !form && (
        <Modal title={dialog.record ? `Edit ${columns[0].text(dialog.record)}` : addLabel} onClose={() => setDialog(null)}>
          <Form fields={typeof fields === 'function' ? fields(dialog.record) : fields} values={dialog.record} onSubmit={save} onCancel={() => setDialog(null)} submitLabel={dialog.record ? 'Save changes' : addLabel} />
        </Modal>
      )}
      {dialog?.kind === 'delete' && (
        <Confirm title={`Delete ${columns[0].text(dialog.record)}?`} body="This cannot be undone." confirmLabel="Delete" onConfirm={remove} onClose={() => setDialog(null)} />
      )}
    </section>
  )
}

export const column = (label, value, more) => ({ label, render: value, text: value, ...more })
