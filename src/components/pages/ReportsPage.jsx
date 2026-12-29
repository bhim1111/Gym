import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { useSession } from '../../data/Session.jsx'
import { financeSeries } from '../../data/mockData.js'
import { api, query } from '../../lib/api.js'
import { day, number } from '../../lib/format.js'
import { FinanceChart } from '../dashboard/Statistics.jsx'
import { Card, CardHeader } from '../ui/Card.jsx'
import { inputClass } from '../ui/Form.jsx'
import { ErrorNote } from '../ui/Modal.jsx'
import { PageTitle } from '../ui/Records.jsx'

function Breakdown({ title, rows, total, format }) {
  return (
    <Card>
      <CardHeader title={title} />
      {!rows.length && <p className="text-sm text-muted">Nothing in this period.</p>}
      <ul className="space-y-4 text-sm">
        {rows.map((r) => (
          <li key={r.label}>
            <div className="mb-1.5 flex justify-between gap-4"><span className="text-muted">{r.label}</span><strong>{format(r.total)}</strong></div>
            <div className="h-2 overflow-hidden rounded-full bg-raised"><div className="grow-x h-full rounded-r-full bg-accent" style={{ width: `${total > 0 ? (r.total / total) * 100 : 0}%` }} /></div>
          </li>
        ))}
      </ul>
    </Card>
  )
}

export function ReportsPage() {
  const { today, money } = useSession()
  const year = today.slice(0, 4)
  const [period, setPeriod] = useState({ from: `${year}-01-01`, to: today })
  const [state, setState] = useState({})

  useEffect(() => {
    if (!period.from || !period.to) return
    const stop = new AbortController()
    api(`report/?${query(period)}`, { signal: stop.signal })
      .then((data) => setState({ data }), (e) => e.name !== 'AbortError' && setState({ error: e.message }))
    return () => stop.abort()
  }, [period])

  const { data, error } = state
  const several = data && data.months.length && data.months[0].month.slice(0, 4) !== data.months.at(-1).month.slice(0, 4)
  const months = data?.months.map((m) => ({
    month: new Date(`${m.month}T12:00:00`).toLocaleDateString('en-GB', { month: 'short', year: several ? '2-digit' : undefined }),
    income: Number(m.income), expense: Number(m.expense),
  }))
  const figures = data && [
    ['Income', money.full(data.income)], ['Expenses', money.full(data.expense)], ['Net', money.full(data.income - data.expense)],
    ['Joined', number(data.joined)], ['Left', number(data.left)], ['Check-ins', number(data.visits)],
  ]

  return (
    <>
      <PageTitle title="Reports" text={data ? `${day(data.from)} to ${day(data.to)}` : 'Income, costs and activity.'}>
        <div className="flex flex-wrap gap-3">
          {[['payments', 'payments'], ['pt', 'PT'], ['sales', 'sales'], ['expenses', 'expenses'], ['payroll', 'payroll']].map(([kind, label]) => (
            <a key={kind} href={`/api/export/${kind}/?${query(period)}`} download className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line px-5 text-sm font-bold transition-colors hover:bg-raised">
              <Download size={18} strokeWidth={1.75} aria-hidden="true" />Export {label}
            </a>
          ))}
        </div>
      </PageTitle>
      <div className="mb-6 flex flex-wrap gap-4">
        {[['from', 'From'], ['to', 'To']].map(([key, label]) => (
          <label key={key} className="text-sm font-semibold">{label}
            <input type="date" value={period[key]} onChange={(e) => setPeriod({ ...period, [key]: e.target.value })} className={`${inputClass} mt-1.5 block font-normal`} />
          </label>
        ))}
      </div>
      <ErrorNote>{error}</ErrorNote>
      {!data && !error && <p role="status" className="py-10 text-muted">Loading…</p>}
      {data && (
        <div className="space-y-6">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-5 rounded-card bg-card p-4 sm:p-6 lg:grid-cols-3 2xl:grid-cols-6">
            {figures.map(([label, value]) => <div key={label}><dt className="text-sm text-muted">{label}</dt><dd className="mt-1 text-base font-extrabold sm:text-xl">{value}</dd></div>)}
          </dl>
          {months.length > 0 && (
            <Card><CardHeader title="Income against expenses" subtitle="By month" /><FinanceChart rows={months} series={financeSeries} /></Card>
          )}
          <div className="grid gap-6 lg:grid-cols-3">
            <Breakdown title="Where income comes from" rows={data.bySource} total={data.income} format={money.full} />
            <Breakdown title="Income by method" rows={data.byMethod} total={data.income} format={money.full} />
            <Breakdown title="Expenses by category" rows={data.byCategory} total={data.expense} format={money.full} />
          </div>
        </div>
      )}
    </>
  )
}
