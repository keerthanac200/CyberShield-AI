import { Loader2, RefreshCw } from 'lucide-react';
import { useBackendHealth } from '../hooks/useBackendHealth.js';

const STATUS_STYLES = {
  checking: {
    pill: 'border-[#EAD9AE] bg-[#FCF8EC] text-[#8C6214]',
    dot: 'bg-[#C28B20] animate-pulse',
    label: 'API Checking',
  },
  online: {
    pill: 'border-[#C5E0D0] bg-[#F1F8F4] text-[#1D6B48]',
    dot: 'bg-[#2A855C]',
    label: 'API Online',
  },
  offline: {
    pill: 'border-[#EFCACA] bg-[#FDF2F2] text-[#A62626]',
    dot: 'bg-[#C53030]',
    label: 'API Offline',
  },
};

export default function BackendStatusBadge({ className = '', showRetry = false }) {
  const { status, error, refresh } = useBackendHealth();
  const cfg = STATUS_STYLES[status] || STATUS_STYLES.offline;

  return (
    <div className={`inline-flex items-center gap-1.5 ${className}`}>
      <span
        className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[11.5px] font-medium whitespace-nowrap ${cfg.pill}`}
        title={
          status === 'online'
            ? 'CyberShield AI backend health check passed'
            : status === 'checking'
              ? 'Checking CyberShield AI backend health...'
              : error || 'Backend API is currently unreachable'
        }
        aria-live="polite"
      >
        {status === 'checking' ? (
          <Loader2 className="h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />
        ) : (
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${cfg.dot}`} aria-hidden="true" />
        )}
        <span>{cfg.label}</span>
      </span>

      {showRetry && status === 'offline' && (
        <button
          type="button"
          onClick={refresh}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#E6E5DF] bg-white text-[#4B5565] transition-colors hover:bg-[#F3F1EB] hover:text-[#202938] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40"
          aria-label="Retry backend health check"
          title="Retry connection"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
