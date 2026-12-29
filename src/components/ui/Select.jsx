import { ChevronDown } from 'lucide-react'

export function Select({ label, value, onChange, options }) {
  return (
    <span className="relative inline-flex">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-9 cursor-pointer appearance-none rounded-lg border border-line bg-card pl-3 pr-9 text-sm text-white transition-colors hover:bg-raised"
      >
        {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
      </select>
      <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
    </span>
  )
}
