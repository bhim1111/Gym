export function Card({ as: Tag = 'section', className = '', children, ...rest }) {
  return (
    <Tag
      className={`min-w-0 rounded-card border border-transparent bg-card p-6 transition-colors hover:border-line ${className}`}
      {...rest}
    >
      {children}
    </Tag>
  )
}

export function CardHeader({ title, subtitle, id, children }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className="text-lg font-bold leading-snug">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {children}
    </div>
  )
}
