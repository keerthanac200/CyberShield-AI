import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Server,
  ShieldCheck,
} from 'lucide-react';
import DemoBadge from './DemoBadge.jsx';

const ICON_MAP = {
  AlertTriangle,
  ShieldCheck,
  Server,
  Activity,
};

const ACCENT_STYLES = {
  cyan: {
    iconWrap: 'bg-cyan-500/12 text-cyan-400 ring-cyan-500/25',
    borderHover: 'hover:border-cyan-500/40',
    glow: 'from-cyan-500/8',
  },
  blue: {
    iconWrap: 'bg-blue-500/12 text-blue-400 ring-blue-500/25',
    borderHover: 'hover:border-blue-500/40',
    glow: 'from-blue-500/8',
  },
  rose: {
    iconWrap: 'bg-rose-500/12 text-rose-400 ring-rose-500/25',
    borderHover: 'hover:border-rose-500/40',
    glow: 'from-rose-500/8',
  },
  emerald: {
    iconWrap: 'bg-emerald-500/12 text-emerald-400 ring-emerald-500/25',
    borderHover: 'hover:border-emerald-500/40',
    glow: 'from-emerald-500/8',
  },
};

const TREND_STYLES = {
  positive: 'text-emerald-400',
  warning: 'text-amber-300',
  neutral: 'text-slate-400',
};

export default function StatCard({ metric }) {
  const Icon = ICON_MAP[metric.iconName] || ShieldCheck;
  const accent = ACCENT_STYLES[metric.accent] || ACCENT_STYLES.cyan;
  const trendColor = TREND_STYLES[metric.trendTone] || TREND_STYLES.neutral;

  return (
    <article
      className={`group relative overflow-hidden rounded-2xl border border-navy-700/80 bg-gradient-to-b ${accent.glow} to-transparent bg-navy-900/85 p-5 shadow-lg shadow-black/20 transition-all duration-200 ${accent.borderHover}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-xl ring-1 ${accent.iconWrap}`}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <DemoBadge label={metric.badgeLabel || 'Demo'} tone="slate" />
      </div>

      <div className="mt-4 space-y-1">
        <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
          {metric.label}
        </p>
        <p className="text-3xl font-bold tracking-tight text-white tabular-nums">
          {metric.value}
        </p>
        <p className="text-xs text-slate-400">{metric.sublabel}</p>
      </div>

      <div className="mt-4 flex items-center gap-1.5 border-t border-navy-700/60 pt-3">
        <ArrowUpRight className={`h-3.5 w-3.5 ${trendColor}`} aria-hidden="true" />
        <span className={`text-xs font-medium ${trendColor}`}>
          {metric.trend}
        </span>
      </div>
    </article>
  );
}
