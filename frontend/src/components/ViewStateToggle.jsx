const OPTIONS = [
  { id: 'ready', label: 'Sample' },
  { id: 'loading', label: 'Loading' },
  { id: 'empty', label: 'Empty' },
  { id: 'error', label: 'Error' },
];

export default function ViewStateToggle({ value, onChange }) {
  return (
    <div className="flex items-center gap-2">
      <span className="hidden text-[11px] font-medium text-[#64748B] sm:inline">
        UI state:
      </span>
      <div
        role="group"
        aria-label="Preview UI state"
        className="inline-flex items-center rounded-lg border border-[#E5E9F0] bg-[#F3F5F8] p-0.5"
      >
        {OPTIONS.map((option) => {
          const active = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onChange(option.id)}
              aria-pressed={active}
              className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30 ${
                active
                  ? 'bg-white text-[#1E2430] shadow-xs'
                  : 'text-[#64748B] hover:text-[#1E2430]'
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
