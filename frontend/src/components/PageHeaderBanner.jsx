import DemoBadge from './DemoBadge.jsx';

export default function PageHeaderBanner({
  icon: Icon,
  title,
  description,
  badges = [],
  actions = null,
}) {
  return (
    <header className="flex flex-col gap-4 border-b border-[#E6E5DF] pb-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="max-w-2xl space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {Icon && (
            <Icon className="h-5 w-5 shrink-0 text-[#315E91]" strokeWidth={1.85} aria-hidden="true" />
          )}
          <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-[#202938]">
            {title}
          </h2>
          {badges.map((badge) => (
            <DemoBadge
              key={badge.label}
              label={badge.label}
              tone={badge.tone || 'slate'}
            />
          ))}
        </div>
        {description && (
          <p className="text-[13.5px] leading-relaxed text-[#697586]">{description}</p>
        )}
      </div>

      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
