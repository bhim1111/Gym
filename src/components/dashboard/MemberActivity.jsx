import { useState } from 'react'
import { useDashboard } from '../../data/DashboardData.jsx'
import { Card, CardHeader } from '../ui/Card.jsx'

// Bubble centres, in data order. Radius uses the square root, so area matches visits.
const centres = [[222, 84], [196, 172], [54, 170], [116, 188], [112, 98]]
const largest = 63
const view = { x: 8, y: 26, width: 272, height: 212 }
// Keeps a whole bubble, with its outline, inside the drawing.
const inside = (centre, r, from, size) => Math.min(Math.max(centre, from + r + 1), from + size - r - 1)

export function MemberActivity() {
  const { attendance, visitors: total } = useDashboard()
  const busiest = Math.max(...attendance.map((a) => a.visits), 1)
  const radius = (visits) => largest * Math.sqrt(visits / busiest)
  const [active, setActive] = useState(null)
  const shown = active === null ? null : attendance[active]

  return (
    <Card aria-labelledby="activity-title" className="flex flex-col">
      <CardHeader id="activity-title" title="Member Activity" subtitle="Check-ins today by time slot" />
      <div className="flex flex-1 flex-col items-center justify-between gap-4 sm:flex-row sm:justify-center sm:gap-10 xl:flex-col xl:justify-between xl:gap-4">
        <svg viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} className="w-full max-w-68" aria-hidden="true">
          {attendance.map((a, i) => {
            if (!a.visits) return null
            const r = radius(a.visits)
            const x = inside(centres[i][0], r, view.x, view.width)
            const y = inside(centres[i][1], r, view.y, view.height)
            return (
              <g
                key={a.slot}
                onPointerEnter={() => setActive(i)}
                onPointerLeave={() => setActive(null)}
                className="transition-opacity"
                opacity={active === null || active === i ? 1 : 0.35}
              >
                <circle cx={x} cy={y} r={r} fill={a.color} fillOpacity="0.94" stroke={a.edge ?? 'var(--color-card)'} strokeWidth="2" />
                <text x={x} y={y + 7} textAnchor="middle" fill={a.ink} fontSize="20" fontWeight="800">{a.visits}</text>
              </g>
            )
          })}
        </svg>
        <div className="w-full sm:max-w-72 xl:max-w-none">
          <ul className="-mx-2 text-sm">
            {attendance.map((a, i) => (
              <li key={a.slot}>
                <button
                  type="button"
                  onPointerEnter={() => setActive(i)}
                  onPointerLeave={() => setActive(null)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  className={`flex min-h-7 w-full items-center gap-2 rounded px-2 text-left transition-colors ${active === i ? 'bg-raised' : ''}`}
                >
                  <span className="size-3 shrink-0 rounded-full border" style={{ background: a.color, borderColor: a.edge ?? a.color }} />
                  <span>{a.slot}</span>
                  <span className={`ml-auto whitespace-nowrap ${active === i ? 'text-white' : 'text-muted'}`}>{a.hours}</span>
                  <span className="sr-only">, {a.visits} check-ins</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 border-t border-line pt-2 text-sm text-muted">
            {shown
              ? <><strong className="text-white">{shown.visits}</strong> check-ins, {total ? Math.round((shown.visits / total) * 100) : 0}% of today</>
              : total ? <><strong className="text-white">{total}</strong> check-ins in total</> : 'No check-ins yet today'}
          </p>
        </div>
      </div>
    </Card>
  )
}
