import { AlertTriangle, Inbox, Loader2, RotateCcw } from 'lucide-react';
import DemoBadge from './DemoBadge.jsx';

export default function StatePanel({
  variant = 'empty',
  title,
  description,
  actionLabel,
  onAction,
  skeletonCount = 4,
  isPreviewState = false,
}) {
  if (variant === 'loading') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="space-y-4 rounded-2xl border border-navy-700/80 bg-navy-900/85 p-6 shadow-lg shadow-black/20"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-medium text-cyan-300">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>{title || 'Loading layout preview...'}</span>
          </div>
          {isPreviewState && (
            <DemoBadge label="Simulated Loading State" tone="blue" />
          )}
        </div>
        {description && (
          <p className="text-xs text-slate-400">{description}</p>
        )}
        <div className="space-y-3 pt-2">
          {Array.from({ length: skeletonCount }).map((_, idx) => (
            <div
              key={idx}
              className="flex flex-col gap-3 rounded-xl border border-navy-700/50 bg-navy-950/60 p-4 animate-pulse sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-2 sm:w-2/3">
                <div className="h-3.5 w-3/4 rounded bg-navy-800" />
                <div className="h-2.5 w-1/2 rounded bg-navy-800/70" />
              </div>
              <div className="flex items-center gap-2">
                <div className="h-6 w-16 rounded-full bg-navy-800" />
                <div className="h-6 w-20 rounded-full bg-navy-800/70" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const isError = variant === 'error';
  const Icon = isError ? AlertTriangle : Inbox;

  return (
    <div
      role={isError ? 'alert' : undefined}
      className={`flex flex-col items-center justify-center rounded-2xl border px-6 py-12 text-center shadow-lg shadow-black/20 ${
        isError
          ? 'border-rose-500/35 bg-rose-500/5'
          : 'border-navy-700/80 bg-navy-900/85'
      }`}
    >
      <div
        className={`flex h-12 w-12 items-center justify-center rounded-2xl ring-1 ${
          isError
            ? 'bg-rose-500/12 text-rose-400 ring-rose-500/30'
            : 'bg-cyan-500/12 text-cyan-400 ring-cyan-500/25'
        }`}
      >
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>

      {isPreviewState && (
        <DemoBadge
          label={isError ? 'Simulated Error State' : 'Simulated Empty State'}
          tone={isError ? 'amber' : 'slate'}
          className="mt-4"
        />
      )}

      <h3 className="mt-3 text-base font-semibold text-white">
        {title || (isError ? 'Unable to load preview content' : 'No items to display')}
      </h3>

      {description && (
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
          {description}
        </p>
      )}

      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className={`mt-5 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
            isError
              ? 'border border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
              : 'border border-cyan-500/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
          }`}
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{actionLabel}</span>
        </button>
      )}
    </div>
  );
}
