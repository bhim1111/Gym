export function Logo({ name, tagline, compact }) {
  return (
    <div className="flex items-center gap-3">
      <svg width="40" height="40" viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
        <rect width="32" height="32" rx="8" fill="var(--color-accent)" />
        <path d="M9 8l14 16M23 8L9 24" fill="none" stroke="var(--color-on-accent)" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <div className={compact ? 'md:sr-only xl:not-sr-only' : ''}>
        <p className="text-lg font-extrabold leading-tight">{name}</p>
        <p className="text-xs text-muted">{tagline}</p>
      </div>
    </div>
  )
}
