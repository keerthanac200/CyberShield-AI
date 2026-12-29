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
      <div className="rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] px-4 py-3 text-xs text-[#64748B]">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {heading && (
        <h4 className="text-[11px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
          {heading}
        </h4>
      )}

      <div className="divide-y divide-[#EDF0F5] overflow-hidden rounded-xl border border-[#E5E9F0] bg-white">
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
              className="flex flex-col gap-3 p-4 transition-colors hover:bg-[#F8F9FB] sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]">
                    {isHelpline ? (
                      <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </span>
                  <span className="text-[13.5px] font-semibold text-[#1E2430]">
                    {resource.name}
                  </span>
                  {resource.verified && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#CBE3D7] bg-[#F0F7F4] px-1.5 py-0.5 text-[10.5px] font-medium text-[#246348]">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Verified
                    </span>
                  )}
                </div>

                {resource.description && (
                  <p className="text-xs leading-relaxed text-[#64748B]">
                    {resource.description}
                  </p>
                )}

                <p className="break-all font-mono text-xs font-medium text-[#2E5E96]">
                  {resource.value}
                </p>
              </div>

              <div className="shrink-0">
                {safeTel && (
                  <a
                    href={safeTel}
                    className="cs-btn-primary h-8.5 px-3.5 text-xs"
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
                    className="cs-btn-secondary h-8.5 px-3.5 text-xs"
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
