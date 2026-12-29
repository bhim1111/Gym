export function Tabs({ tabs, value, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="mb-6 flex flex-wrap gap-2">
      {tabs.map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={t === value}
          onClick={() => onChange(t)}
          className={`min-h-11 rounded-lg px-4 text-sm transition-colors ${t === value ? 'bg-raised font-bold text-white' : 'text-muted hover:bg-raised hover:text-white'}`}
        >
          {t}
        </button>
      ))}
    </div>
  )
}
