import DemoBadge from './DemoBadge.jsx';

const BAR_COLORS = {
  phishing: 'bg-[#315E91]',
  malware: 'bg-[#5A7FA8]',
  'brute-force': 'bg-[#C28B20]',
  anomalies: 'bg-[#C53030]',
};

export default function ThreatBreakdownCard({ categories }) {
  const total = categories.reduce((sum, item) => sum + item.count, 0);

  return (
    <section
      aria-labelledby="threat-breakdown-heading"
      className="cs-card flex h-full flex-col p-5"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2
            id="threat-breakdown-heading"
            className="text-[14.5px] font-semibold tracking-[-0.01em] text-[#202938]"
          >
            Threat Categories
          </h2>
          <p className="mt-0.5 text-xs text-[#697586] tabular-nums">
            {total.toLocaleString()} simulated sample events
          </p>
        </div>
        <DemoBadge label="Sample" tone="slate" />
      </div>

      {/* Unified proportional composition bar */}
      <div
        className="mt-4 flex h-2.5 w-full overflow-hidden rounded-[4px] bg-[#F3F1EB]"
        aria-hidden="true"
      >
        {categories.map((item) => (
          <div
            key={item.id}
            className={`${BAR_COLORS[item.id] || 'bg-[#697586]'} h-full border-r border-white last:border-r-0`}
            style={{ width: `${item.percentage}%` }}
          />
        ))}
      </div>

      {/* Structured breakdown rows */}
      <div className="mt-4 flex-1 divide-y divide-[#EEEDE8] border-t border-[#EEEDE8]">
        {categories.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-3 py-3 text-[13px]"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-[2px] ${BAR_COLORS[item.id] || 'bg-[#697586]'}`}
                aria-hidden="true"
              />
              <span className="truncate font-medium text-[#202938]">
                {item.label}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-3 tabular-nums">
              <span className="font-semibold text-[#202938]">{item.count}</span>
              <span className="w-8 text-right text-xs text-[#697586]">
                {item.percentage}%
              </span>
            </div>
          </div>
        ))}
      </div>

      <p className="mt-3 rounded-md border border-[#EEEDE8] bg-[#F8F7F3] px-3 py-2 text-[11px] leading-relaxed text-[#697586]">
        Shares are static illustrative values and do not reflect live traffic.
      </p>
    </section>
  );
}
