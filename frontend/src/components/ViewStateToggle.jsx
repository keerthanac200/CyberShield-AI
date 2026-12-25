const OPTIONS = [
  { id: 'ready', label: 'Sample Data' },
  { id: 'loading', label: 'Loading' },
  { id: 'empty', label: 'Empty' },
  { id: 'error', label: 'Error' },
];

export default function ViewStateToggle({ value, onChange }) {
  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        Preview UI state
      </span>
      <div
        role="group"
        aria-label="Preview UI state"
        className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-navy-700/80 bg-navy-950/90 p-1"
      >
        {OPTIONS.map((option) => {
          const active = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onChange(option.id)}
              aria-pressed={active}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                active
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-sm shadow-cyan-500/20'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
