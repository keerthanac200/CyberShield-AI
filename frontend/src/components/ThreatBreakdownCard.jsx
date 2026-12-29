import DemoBadge from './DemoBadge.jsx';

const BAR_COLORS = {
  phishing: 'bg-[#2E5E96]',
  malware: 'bg-[#6F99C7]',
  'brute-force': 'bg-[#B7AFD4]',
  anomalies: 'bg-[#CBD5E1]',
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
            className="text-[14px] font-semibold tracking-[-0.01em] text-[#1E2430]"
          >
            Threat Categories
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
            {total.toLocaleString()} illustrative sample events
          </p>
        </div>
        <DemoBadge label="Sample" tone="slate" />
      </div>

      <div
        className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full bg-[#F1F4F8]"
        aria-hidden="true"
      >
        {categories.map((item) => (
          <div
            key={item.id}
            className={`${BAR_COLORS[item.id] || 'bg-[#94A3B8]'} h-full border-r border-white last:border-r-0`}
            style={{ width: `${item.percentage}%` }}
          />
        ))}
      </div>

      <div className="mt-4 flex-1 divide-y divide-[#EDF0F5] border-t border-[#EDF0F5]">
        {categories.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-3 py-2.5 text-[13px]"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-sm ${BAR_COLORS[item.id] || 'bg-[#94A3B8]'}`}
                aria-hidden="true"
              />
              <span className="truncate font-medium text-[#334155]">
                {item.label}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-3 tabular-nums">
              <span className="font-semibold text-[#1E2430]">{item.count}</span>
              <span className="w-8 text-right text-xs text-[#64748B]">
                {item.percentage}%
              </span>
            </div>
          </div>
        ))}
      </div>

      <p className="mt-3 rounded-lg border border-[#EDF0F5] bg-[#F8F9FB] px-3 py-2 text-[11px] leading-relaxed text-[#64748B]">
        Shares are static illustrative values and do not reflect live traffic.
      </p>
    </section>
  );
}
