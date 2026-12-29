import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useDashboard } from '../../data/DashboardData.jsx'
import { tiers } from '../../data/mockData.js'
import { number } from '../../lib/format.js'
import { useIntroAnimation } from '../../lib/useIntroAnimation.js'
import { Card, CardHeader } from '../ui/Card.jsx'
import { axisProps, axisTicks, ChartTooltip, DataTable, LineKey, useTableView } from '../ui/Chart.jsx'

const total = { label: 'Total', value: (row) => tiers.reduce((sum, t) => sum + (row[t.key] ?? 0), 0) }

const endLabel = (tier, last) => ({ index, x, y }) =>
  index === last ? <text x={x + 12} y={y + 4} fill="#fff" fontSize="13" fontWeight="700">{tier.label}</text> : null

export function MembershipReport() {
  const { membership, year } = useDashboard()
  const last = membership.findLastIndex((m) => m.gold !== undefined)
  const ticks = axisTicks(membership, tiers)
  const [asTable, toggle] = useTableView()
  const intro = useIntroAnimation(700)
  return (
    <Card aria-labelledby="report-title">
      <CardHeader id="report-title" title="Membership Status Report" subtitle={`Active members per tier, January to December ${year}`}>
        {toggle}
      </CardHeader>
      {asTable ? (
        <DataTable caption="Active members per tier by month" rows={membership} series={tiers} format={number} />
      ) : (
        <>
          <ul className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
            {tiers.map((t) => <li key={t.key} className="flex items-center gap-2"><LineKey color={t.color} dash={t.dash} width={28} />{t.label}</li>)}
          </ul>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={membership} margin={{ top: 8, right: 72, bottom: 0, left: 0 }} title="Active members per tier by month">
                <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="2 5" />
                <XAxis dataKey="month" {...axisProps} tickMargin={10} padding={{ left: 12 }} minTickGap={8} />
                <YAxis {...axisProps} width={48} domain={[0, ticks.at(-1)]} ticks={ticks} tickFormatter={number} />
                <Tooltip
                  content={<ChartTooltip year={year} series={tiers} format={number} footer={total} />}
                  cursor={{ stroke: '#fff', strokeOpacity: 0.6, strokeWidth: 1 }}
                />
                {tiers.map((t) => (
                  <Line
                    key={t.key}
                    type="monotone"
                    dataKey={t.key}
                    name={t.label}
                    stroke={t.color}
                    strokeWidth={2.5}
                    strokeDasharray={t.dash}
                    strokeLinecap="round"
                    dot={false}
                    activeDot={{ r: 5, stroke: 'var(--color-card)', strokeWidth: 2 }}
                    label={endLabel(t, last)}
                    {...intro}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </Card>
  )
}
