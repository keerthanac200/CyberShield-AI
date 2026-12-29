import { Loader2, RefreshCw } from 'lucide-react';
import { useBackendHealth } from '../hooks/useBackendHealth.js';

const STATUS_STYLES = {
  checking: {
    pill: 'border-[#EBD9AE] bg-[#FDF8EC] text-[#826016]',
    dot: 'bg-[#C29638] animate-pulse',
    label: 'API Checking',
  },
  online: {
    pill: 'border-[#CBE3D7] bg-[#F0F7F4] text-[#246348]',
    dot: 'bg-[#3F8F6B]',
    label: 'API Online',
  },
  offline: {
    pill: 'border-[#E6C2C2] bg-[#FAEDED] text-[#872B2B]',
    dot: 'bg-[#B84A4A]',
    label: 'API Offline',
  },
};

export default function BackendStatusBadge({ className = '', showRetry = false }) {
  const { status, error, refresh } = useBackendHealth();
  const cfg = STATUS_STYLES[status] || STATUS_STYLES.offline;

  return (
    <div className={`inline-flex items-center gap-1.5 ${className}`}>
      <span
        className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11.5px] font-medium whitespace-nowrap ${cfg.pill}`}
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
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E9F0] bg-white text-[#475569] transition-colors hover:bg-[#F3F5F8] hover:text-[#1E2430] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30"
          aria-label="Retry backend health check"
          title="Retry connection"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
