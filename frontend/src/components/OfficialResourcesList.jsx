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
      <div className="rounded-md border border-[#E6E5DF] bg-[#F8F7F3] px-4 py-3 text-xs text-[#697586]">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {heading && (
        <h4 className="text-[11px] font-semibold tracking-wide text-[#697586] uppercase">
          {heading}
        </h4>
      )}

      <div className="divide-y divide-[#EEEDE8] overflow-hidden rounded-md border border-[#E6E5DF] bg-white">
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
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {isHelpline ? (
                    <PhoneCall className="h-4 w-4 shrink-0 text-[#315E91]" aria-hidden="true" />
                  ) : (
                    <Globe className="h-4 w-4 shrink-0 text-[#315E91]" aria-hidden="true" />
                  )}
                  <span className="text-[13.5px] font-semibold text-[#202938]">
                    {resource.name}
                  </span>
                  {resource.verified && (
                    <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#C5E0D0] bg-[#F1F8F4] px-1.5 py-0.5 text-[10.5px] font-medium text-[#1D6B48]">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Verified
                    </span>
                  )}
                </div>

                {resource.description && (
                  <p className="text-xs leading-relaxed text-[#697586]">
                    {resource.description}
                  </p>
                )}

                <p className="font-mono text-xs font-medium text-[#315E91] break-all">
                  {resource.value}
                </p>
              </div>

              <div className="shrink-0">
                {safeTel && (
                  <a
                    href={safeTel}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#C5E0D0] bg-[#F1F8F4] px-3 text-xs font-semibold text-[#1D6B48] transition-colors hover:bg-[#E2F2E8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2A855C]/40"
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
                    className="cs-btn-secondary h-8 px-3 text-xs"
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
