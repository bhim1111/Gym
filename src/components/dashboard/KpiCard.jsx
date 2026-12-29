import { number, signed } from '../../lib/format.js'
import { Card } from '../ui/Card.jsx'
import { Trend } from '../ui/Trend.jsx'

export function KpiCard({ title, icon: Icon, value, trend, period, className }) {
  return (
    <Card as="article" className={className}>
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-muted">{title}</h2>
        <span className="grid size-11 place-items-center rounded-lg bg-raised text-accent">
          <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
        </span>
      </div>
      <p className="mt-3 text-[44px] font-extrabold leading-none">{number(value)}</p>
      <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
        {trend === null ? 'No earlier figure to compare' : <><Trend down={trend < 0}>{signed(trend)}</Trend>{period}</>}
      </p>
    </Card>
  )
}
