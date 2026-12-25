import { CheckCircle2, ExternalLink, Globe, PhoneCall } from 'lucide-react';

function isSafeHttpUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export default function OfficialResourcesList({
  resources = [],
  heading = 'Official Verified Resources',
  emptyText = null,
}) {
  if (!Array.isArray(resources) || resources.length === 0) {
    if (!emptyText) return null;
    return (
      <div className="rounded-xl border border-navy-700/70 bg-navy-950/60 p-4 text-xs text-slate-400">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {heading && (
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          {heading}
        </h4>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {resources.map((resource, idx) => {
          const isHelpline = resource.resource_type === 'helpline';
          const isPortal = resource.resource_type === 'portal';
          const safePortalUrl = isPortal && isSafeHttpUrl(resource.value);
          const safeTel =
            isHelpline && typeof resource.value === 'string'
              ? `tel:${resource.value.replace(/[^\d+]/g, '')}`
              : null;

          return (
            <article
              key={`${resource.name}-${resource.value}-${idx}`}
              className="flex flex-col justify-between gap-3 rounded-xl border border-cyan-500/25 bg-navy-950/75 p-4"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-cyan-300">
                    {isHelpline ? (
                      <PhoneCall className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    <span className="text-xs font-semibold text-white">
                      {resource.name}
                    </span>
                  </div>

                  {resource.verified && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Verified
                    </span>
                  )}
                </div>

                {resource.description && (
                  <p className="text-xs leading-relaxed text-slate-400">
                    {resource.description}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-navy-700/60 pt-3">
                <span className="truncate font-mono text-xs font-semibold text-cyan-200">
                  {resource.value}
                </span>

                {safeTel && (
                  <a
                    href={safeTel}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                  >
                    <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Call {resource.value}</span>
                  </a>
                )}

                {safePortalUrl && (
                  <a
                    href={resource.value}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    <span>Open portal</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
