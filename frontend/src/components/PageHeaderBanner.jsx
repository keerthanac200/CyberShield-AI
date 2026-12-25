import DemoBadge from './DemoBadge.jsx';

export default function PageHeaderBanner({
  icon: Icon,
  title,
  description,
  badges = [],
  actions = null,
}) {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-navy-700/80 bg-gradient-to-r from-[#0b1933] via-[#0d1f3f] to-[#0a1b36] p-5 shadow-xl shadow-black/25 sm:p-6">
      <div
        className="pointer-events-none absolute -right-14 -top-14 h-48 w-48 rounded-full bg-cyan-500/12 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute bottom-0 left-1/4 h-36 w-64 rounded-full bg-blue-600/10 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-4">
          {Icon && (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500/20 to-cyan-500/15 text-cyan-400 ring-1 ring-cyan-500/30">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </div>
          )}
          <div className="max-w-2xl space-y-2">
            {badges.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {badges.map((badge) => (
                  <DemoBadge
                    key={badge.label}
                    label={badge.label}
                    tone={badge.tone || 'cyan'}
                  />
                ))}
              </div>
            )}
            <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              {title}
            </h2>
            <p className="text-sm leading-relaxed text-slate-300">{description}</p>
          </div>
        </div>

        {actions && <div className="shrink-0">{actions}</div>}
      </div>
    </section>
  );
}
