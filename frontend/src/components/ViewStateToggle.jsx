const OPTIONS = [
  { id: 'ready', label: 'Sample' },
  { id: 'loading', label: 'Loading' },
  { id: 'empty', label: 'Empty' },
  { id: 'error', label: 'Error' },
];

export default function ViewStateToggle({ value, onChange }) {
  return (
    <div className="flex items-center gap-2">
      <span className="hidden text-[11px] font-medium text-[#697586] sm:inline">
        UI state:
      </span>
      <div
        role="group"
        aria-label="Preview UI state"
        className="inline-flex items-center rounded-md border border-[#E6E5DF] bg-[#F3F1EB] p-0.5"
      >
        {OPTIONS.map((option) => {
          const active = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onChange(option.id)}
              aria-pressed={active}
              className={`rounded-[5px] px-2.5 py-1 text-[11.5px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40 ${
                active
                  ? 'bg-white text-[#202938] shadow-[0_1px_2px_rgba(32,41,56,0.08)]'
                  : 'text-[#697586] hover:text-[#202938]'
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
