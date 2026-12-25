import { Bug, KeyRound, MailWarning, PieChart, Radar } from 'lucide-react';
import DemoBadge from './DemoBadge.jsx';

const ICON_MAP = {
  MailWarning,
  Bug,
  KeyRound,
  Radar,
};

export default function ThreatBreakdownCard({ categories }) {
  const total = categories.reduce((sum, item) => sum + item.count, 0);

  return (
    <section
      aria-labelledby="threat-breakdown-heading"
      className="flex h-full flex-col rounded-2xl border border-navy-700/80 bg-navy-900/85 p-5 shadow-lg shadow-black/20 sm:p-6"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/12 text-blue-400 ring-1 ring-blue-500/25">
              <PieChart className="h-4 w-4" aria-hidden="true" />
            </div>
            <h2
              id="threat-breakdown-heading"
              className="text-base font-semibold tracking-tight text-white"
            >
              Sample Categories
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Placeholder distribution ({total.toLocaleString()} demo events)
          </p>
        </div>
        <DemoBadge label="Demo" tone="blue" />
      </div>

      <div className="mt-6 flex-1 space-y-5">
        {categories.map((item) => {
          const Icon = ICON_MAP[item.iconName] || Radar;
          return (
            <div key={item.id} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  <span className="truncate text-sm font-medium text-slate-200">
                    {item.label}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span className="font-semibold text-white">{item.count}</span>
                  <span className="text-slate-500">{item.percentage}%</span>
                </div>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-navy-800">
                <div
                  className={`h-full rounded-full ${item.colorClass} transition-all duration-300`}
                  style={{ width: `${item.percentage}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-6 rounded-xl border border-navy-700/70 bg-navy-950/60 px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-400">
        Category shares are static illustrative values for layout verification and
        do not reflect detected traffic.
      </div>
    </section>
  );
}
