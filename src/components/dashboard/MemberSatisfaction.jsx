import { Star } from 'lucide-react'
import { useDashboard } from '../../data/DashboardData.jsx'
import { number } from '../../lib/format.js'
import { Card, CardHeader } from '../ui/Card.jsx'

function Stars({ value }) {
  return (
    <span className="flex gap-1" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="relative">
          <Star size={20} strokeWidth={1.75} className="text-muted" />
          <span className="absolute inset-0 overflow-hidden" style={{ width: `${Math.min(Math.max(value - i, 0), 1) * 100}%` }}>
            <Star size={20} strokeWidth={1.75} className="max-w-none fill-accent text-accent" />
          </span>
        </span>
      ))}
    </span>
  )
}

export function MemberSatisfaction() {
  const { satisfaction: { average, ratings, reviews }, year } = useDashboard()
  return (
    <Card aria-labelledby="satisfaction-title" className="flex flex-col">
      <CardHeader id="satisfaction-title" title="Member Satisfaction" subtitle={`Ratings collected in ${year}`} />
      <div className="flex items-center gap-4">
        <p className="text-5xl font-extrabold leading-none">{reviews ? average.toFixed(1) : '–'}<span className="sr-only"> out of 5</span></p>
        <div>
          <Stars value={average} />
          <p className="mt-1 text-sm text-muted">{reviews ? `${number(reviews)} reviews` : 'No ratings yet'}</p>
        </div>
      </div>
      <ul className="mt-6 flex flex-1 flex-col justify-around gap-3 text-sm">
        {ratings.map((r) => (
          <li key={r.stars} className="flex items-center gap-3" title={`${number(r.count)} reviews`}>
            <span className="w-12 shrink-0 text-muted">{r.stars} {r.stars === 1 ? 'star' : 'stars'}</span>
            <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-raised">
              <span className="grow-x block h-full rounded-r-full bg-accent" style={{ width: `${r.percent}%` }} />
            </span>
            <span className="w-9 shrink-0 text-right font-bold tabular-nums">{r.percent}%</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}
