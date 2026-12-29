import DemoBadge from './DemoBadge.jsx';

export default function PageHeaderBanner({
  icon: Icon,
  title,
  description,
  badges = [],
  actions = null,
}) {
  return (
    <header className="flex flex-col gap-4 border-b border-[#E5E9F0] pb-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="flex max-w-2xl items-start gap-3.5">
        {Icon && (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]">
            <Icon className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
          </div>
        )}
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-[#1E2430] sm:text-[24px]">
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
            <p className="text-[13.5px] leading-relaxed text-[#64748B]">
              {description}
            </p>
          )}
        </div>
      </div>

      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  );
}
