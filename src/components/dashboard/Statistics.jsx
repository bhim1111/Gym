import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useDashboard } from '../../data/DashboardData.jsx'
import { useSession } from '../../data/Session.jsx'
import { financeSeries } from '../../data/mockData.js'
import { useIntroAnimation } from '../../lib/useIntroAnimation.js'
import { Card, CardHeader } from '../ui/Card.jsx'
import { axisProps, axisTicks, ChartTooltip, DataTable, useTableView } from '../ui/Chart.jsx'

const net = { label: 'Net', value: (row) => row.income - row.expense }

export function FinanceChart({ rows, series, year }) {
  const { money } = useSession()
  const intro = useIntroAnimation(600)
  const ticks = axisTicks(rows, series)
  const total = (key) => rows.reduce((sum, m) => sum + (m[key] ?? 0), 0)
  return (
    <>
      <ul className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-2">
            <span className="size-3 rounded-sm" style={{ background: s.color }} />
            {s.label} <strong className="text-white">{money.short(total(s.key))}</strong>
          </li>
        ))}
      </ul>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 0, bottom: 0, left: 0 }} barGap={2} barCategoryGap="26%" title="Income and expense by month">
            <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="2 5" />
            <XAxis dataKey="month" {...axisProps} tickMargin={10} minTickGap={4} />
            <YAxis {...axisProps} width={62} domain={[0, ticks.at(-1)]} ticks={ticks} tickFormatter={money.short} />
            <Tooltip content={<ChartTooltip year={year} series={series} format={money.full} footer={net} />} cursor={{ fill: 'var(--color-raised)', radius: 6 }} />
            {series.map((s) => (
              <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} maxBarSize={18} radius={[4, 4, 0, 0]} {...intro} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}

export function Statistics() {
  const { finance, year } = useDashboard()
  const { money } = useSession()
  const [asTable, toggle] = useTableView()
  return (
    <Card aria-labelledby="stats-title">
      <CardHeader id="stats-title" title="Statistics" subtitle={`Income against expenses, ${year}`}>
        {toggle}
      </CardHeader>
      {asTable
        ? <DataTable caption="Income and expense by month" rows={finance} series={financeSeries} format={money.full} />
        : <FinanceChart rows={finance} series={financeSeries} year={year} />}
    </Card>
  )
}
