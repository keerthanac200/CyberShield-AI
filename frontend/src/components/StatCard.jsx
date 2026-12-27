import {
  Activity,
  AlertTriangle,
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

const TREND_STYLES = {
  positive: 'text-[#1D6B48]',
  warning: 'text-[#8C6214]',
  neutral: 'text-[#697586]',
};

const ACCENT_ICON = {
  cyan: 'text-[#315E91]',
  blue: 'text-[#315E91]',
  rose: 'text-[#A62626]',
  emerald: 'text-[#1D6B48]',
};

export default function StatCard({ metric }) {
  const Icon = ICON_MAP[metric.iconName] || ShieldCheck;
  const trendColor = TREND_STYLES[metric.trendTone] || TREND_STYLES.neutral;
  const iconColor = ACCENT_ICON[metric.accent] || 'text-[#315E91]';

  return (
    <article className="cs-card flex flex-col justify-between p-4 transition-colors duration-150 hover:border-[#D4D2C9]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[12px] font-medium text-[#697586]">
          <Icon className={`h-3.5 w-3.5 shrink-0 ${iconColor}`} strokeWidth={1.9} aria-hidden="true" />
          <span>{metric.label}</span>
        </div>
        <DemoBadge label={metric.badgeLabel || 'Demo'} tone="slate" />
      </div>

      <div className="mt-3">
        <p className="text-[26px] font-semibold tracking-[-0.02em] text-[#202938] tabular-nums leading-tight">
          {metric.value}
        </p>
        <p className="mt-1 text-xs text-[#697586]">{metric.sublabel}</p>
      </div>

      {metric.trend && (
        <p className={`mt-3 border-t border-[#EEEDE8] pt-2.5 text-[11.5px] font-medium ${trendColor}`}>
          {metric.trend}
        </p>
      )}
    </article>
  );
}
