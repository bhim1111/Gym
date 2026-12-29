import { TrendingDown, TrendingUp } from 'lucide-react'

// The arrow and the sign carry direction, so the colour is only reinforcement.
export function Trend({ children, down = false }) {
  const Icon = down ? TrendingDown : TrendingUp
  return (
    <span className={`inline-flex items-center gap-1 rounded-md bg-raised px-2 py-1 text-sm font-bold ${down ? 'text-chart-pink' : 'text-up'}`}>
      <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
      {children}
    </span>
  )
}
