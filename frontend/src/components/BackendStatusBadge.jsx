import { Loader2, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useBackendHealth } from '../hooks/useBackendHealth.js';

const STATUS_STYLES = {
  checking: {
    pill: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-200',
    dot: 'bg-cyan-400 animate-pulse',
    label: 'API Checking',
    icon: Loader2,
  },
  online: {
    pill: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
    dot: 'bg-emerald-400',
    label: 'API Online',
    icon: Wifi,
  },
  offline: {
    pill: 'border-rose-500/35 bg-rose-500/12 text-rose-300',
    dot: 'bg-rose-400',
    label: 'API Offline',
    icon: WifiOff,
  },
};

export default function BackendStatusBadge({ className = '', showRetry = false }) {
  const { status, error, refresh } = useBackendHealth();
  const cfg = STATUS_STYLES[status] || STATUS_STYLES.offline;
  const Icon = cfg.icon;

  return (
    <div className={`inline-flex items-center gap-1.5 ${className}`}>
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${cfg.pill}`}
        title={
          status === 'online'
            ? 'CyberShield AI backend health check passed'
            : status === 'checking'
              ? 'Checking CyberShield AI backend health...'
              : error || 'Backend API is currently unreachable'
        }
        aria-live="polite"
      >
        <Icon
          className={`h-3 w-3 shrink-0 ${status === 'checking' ? 'animate-spin' : ''}`}
          aria-hidden="true"
        />
        <span>{cfg.label}</span>
      </span>

      {showRetry && status === 'offline' && (
        <button
          type="button"
          onClick={refresh}
          className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-navy-600 bg-navy-850 text-slate-300 transition-colors hover:border-cyan-500/50 hover:text-cyan-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          aria-label="Retry backend health check"
          title="Retry connection"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
