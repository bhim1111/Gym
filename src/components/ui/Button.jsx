export function Button({ quiet, className = '', children, ...rest }) {
  const look = quiet
    ? 'border border-line text-white hover:bg-raised'
    : 'bg-accent text-on-accent hover:bg-accent-hover active:bg-accent'
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 text-sm font-bold transition-colors disabled:cursor-default disabled:opacity-60 ${look} ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}

export function IconButton({ label, className = '', children, ...rest }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`relative grid size-11 shrink-0 place-items-center rounded-full text-white transition-colors hover:bg-raised ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}
