import { useState } from 'react'
import { ChartLine, Table2 } from 'lucide-react'

// Shared axis props keep every Recharts chart on the same type and spacing.
export const axisProps = {
  axisLine: false,
  tickLine: false,
  tick: { fill: 'var(--color-muted)', fontSize: 13 },
}

// Evenly spaced round ticks from 0 to just above the largest value.
export function axisTicks(rows, series) {
  const max = Math.max(6, ...rows.flatMap((r) => series.map((s) => r[s.key] ?? 0)))
  const power = 10 ** Math.floor(Math.log10(max / 6))
  const step = [1, 2, 5, 10].map((n) => n * power).find((n) => max / n <= 6)
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step)
}

export function LineKey({ color, dash, width = 22 }) {
  return (
    <svg width={width} height="8" aria-hidden="true" className="shrink-0">
      <line x1="1" x2={width - 1} y1="4" y2="4" stroke={color} strokeWidth="3" strokeDasharray={dash} strokeLinecap="round" />
    </svg>
  )
}

export function ChartTooltip({ active, payload, label, year, series, format, footer }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  if (row[series[0].key] === undefined) return null // a month still to come
  return (
    <div className="min-w-44 rounded-lg border border-line bg-page px-4 py-3 text-sm">
      <p className="mb-2 font-bold">{label} {year}</p>
      {series.map((s) => (
        <p key={s.key} className="flex items-center gap-2 py-0.5">
          <LineKey color={s.color} dash={s.dash} />
          <span className="text-muted">{s.label}</span>
          <span className="ml-auto pl-4 font-bold tabular-nums">{format(row[s.key])}</span>
        </p>
      ))}
      {footer && (
        <p className="mt-2 flex justify-between border-t border-line pt-2">
          <span className="text-muted">{footer.label}</span>
          <span className="font-bold tabular-nums">{format(footer.value(row))}</span>
        </p>
      )}
    </div>
  )
}

export function useTableView() {
  const [asTable, setAsTable] = useState(false)
  const Icon = asTable ? ChartLine : Table2
  const toggle = (
    <button
      type="button"
      onClick={() => setAsTable((v) => !v)}
      className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-white transition-colors hover:bg-raised"
    >
      <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
      {asTable ? 'View chart' : 'View table'}
    </button>
  )
  return [asTable, toggle]
}

export function DataTable({ caption, rows, series, format }) {
  return (
    <table className="fade-up w-full text-right text-sm tabular-nums">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b border-line text-muted">
          <th scope="col" className="py-2 text-left font-semibold">Month</th>
          {series.map((s) => <th key={s.key} scope="col" className="py-2 font-semibold">{s.label}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.filter((r) => r[series[0].key] !== undefined).map((r) => (
          <tr key={r.month} className="border-b border-line/50 last:border-0">
            <th scope="row" className="py-1.5 text-left font-semibold">{r.month}</th>
            {series.map((s) => <td key={s.key} className="py-1.5">{format(r[s.key])}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
