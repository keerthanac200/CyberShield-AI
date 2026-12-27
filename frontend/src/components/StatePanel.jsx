import { AlertTriangle, Inbox, RotateCcw } from 'lucide-react';
import DemoBadge from './DemoBadge.jsx';
import BrandedLoader from './BrandedLoader.jsx';

export default function StatePanel({
  variant = 'empty',
  title,
  description,
  actionLabel,
  onAction,
  skeletonCount = 0,
  isPreviewState = false,
}) {
  if (variant === 'loading') {
    return (
      <BrandedLoader
        variant="panel"
        label={title || 'Loading...'}
        description={description}
      >
        {(isPreviewState || skeletonCount > 0) && (
          <div className="space-y-2.5 pt-1">
            {isPreviewState && (
              <div className="flex justify-center">
                <DemoBadge label="Simulated Loading State" tone="blue" />
              </div>
            )}
            {skeletonCount > 0 && (
              <div className="space-y-2 pt-1 text-left">
                {Array.from({ length: Math.min(skeletonCount, 3) }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex animate-pulse items-center justify-between gap-3 rounded-md border border-[#EEEDE8] bg-[#F8F7F3] px-3.5 py-2.5"
                  >
                    <div className="h-2.5 w-2/3 rounded bg-[#E6E5DF]" />
                    <div className="h-4 w-14 rounded bg-[#ECE9E1]" />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </BrandedLoader>
    );
  }

  const isError = variant === 'error';
  const Icon = isError ? AlertTriangle : Inbox;

  return (
    <div
      role={isError ? 'alert' : undefined}
      className={`flex flex-col items-center justify-center rounded-lg border px-6 py-10 text-center ${
        isError
          ? 'border-[#EFCACA] bg-[#FDF2F2]'
          : 'border-[#E6E5DF] bg-white'
      }`}
    >
      <div
        className={`flex h-10 w-10 items-center justify-center rounded-md border ${
          isError
            ? 'border-[#EFCACA] bg-white text-[#A62626]'
            : 'border-[#E6E5DF] bg-[#F8F7F3] text-[#697586]'
        }`}
      >
        <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
      </div>

      {isPreviewState && (
        <DemoBadge
          label={isError ? 'Simulated Error State' : 'Simulated Empty State'}
          tone={isError ? 'amber' : 'slate'}
          className="mt-3"
        />
      )}

      <h3 className={`mt-3 text-sm font-semibold ${isError ? 'text-[#7A1E1E]' : 'text-[#202938]'}`}>
        {title || (isError ? 'Unable to load content' : 'No items to display')}
      </h3>

      {description && (
        <p className={`mt-1 max-w-md text-xs leading-relaxed ${isError ? 'text-[#8F3535]' : 'text-[#697586]'}`}>
          {description}
        </p>
      )}

      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="cs-btn-secondary mt-4 h-8 px-3 text-xs"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{actionLabel}</span>
        </button>
      )}
    </div>
  );
}
