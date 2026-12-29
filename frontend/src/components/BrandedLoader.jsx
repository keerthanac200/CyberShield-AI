import CyberShieldLogo from './CyberShieldLogo.jsx';

const SPINNER_CONFIG = {
  fullscreen: { size: 40, stroke: 2.6, radius: 17 },
  panel: { size: 34, stroke: 2.5, radius: 14 },
  inline: { size: 18, stroke: 2.2, radius: 7.2 },
};

function ProgressRing({ variant = 'panel' }) {
  const cfg = SPINNER_CONFIG[variant] || SPINNER_CONFIG.panel;
  const center = cfg.size / 2;
  const circumference = 2 * Math.PI * cfg.radius;
  const arcLength = circumference * 0.28;

  return (
    <svg
      width={cfg.size}
      height={cfg.size}
      viewBox={`0 0 ${cfg.size} ${cfg.size}`}
      className="cs-orbit-spin shrink-0"
      aria-hidden="true"
    >
      <circle
        cx={center}
        cy={center}
        r={cfg.radius}
        fill="none"
        stroke="#E5E9F0"
        strokeWidth={cfg.stroke}
      />
      <circle
        cx={center}
        cy={center}
        r={cfg.radius}
        fill="none"
        stroke="#2E5E96"
        strokeWidth={cfg.stroke}
        strokeLinecap="round"
        strokeDasharray={`${arcLength} ${circumference - arcLength}`}
      />
    </svg>
  );
}

export default function BrandedLoader({
  variant = 'panel',
  title = 'CyberShield AI',
  label = 'Loading...',
  description = '',
  showWordmark = false,
  action = null,
  className = '',
  children = null,
}) {
  if (variant === 'inline') {
    return (
      <span
        role="status"
        aria-live="polite"
        className={`inline-flex items-center gap-2 text-xs font-medium text-[#2E5E96] ${className}`}
      >
        <ProgressRing variant="inline" />
        <span>{label}</span>
      </span>
    );
  }

  if (variant === 'fullscreen') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#F8F9FB] px-6 text-center transition-opacity duration-300 ease-out ${className}`}
      >
        <div className="cs-shield-pulse rounded-2xl border border-[#E5E9F0] bg-white p-5 shadow-[0_6px_20px_rgba(15,23,42,0.06)]">
          <CyberShieldLogo size={80} decorative />
        </div>

        <div className="mt-5 space-y-1">
          <p className="text-[24px] font-bold tracking-[-0.025em] text-[#1E2430]">
            {title.includes('AI') ? (
              <>
                {title.replace(/\s*AI$/, '')}{' '}
                <span className="text-[#2E5E96]">AI</span>
              </>
            ) : (
              title
            )}
          </p>
          <p className="text-[13.5px] text-[#64748B]">{label}</p>
        </div>

        {description && (
          <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#94A3B8]">
            {description}
          </p>
        )}

        <div className="mt-6">
          <ProgressRing variant="fullscreen" />
        </div>

        {action && <div className="mt-5">{action}</div>}
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`cs-card flex flex-col items-center justify-center px-6 py-10 text-center ${className}`}
    >
      <div className="cs-shield-pulse rounded-xl border border-[#E5E9F0] bg-[#F8F9FB] p-3">
        <CyberShieldLogo size={54} decorative />
      </div>

      <div className="mt-4 space-y-1">
        {showWordmark && (
          <p className="text-[11px] font-semibold tracking-wide text-[#2E5E96] uppercase">
            CyberShield AI
          </p>
        )}
        <p className="text-[14.5px] font-semibold tracking-[-0.01em] text-[#1E2430]">
          {label}
        </p>
        {description && (
          <p className="mx-auto max-w-md text-xs leading-relaxed text-[#64748B]">
            {description}
          </p>
        )}
      </div>

      <div className="mt-5">
        <ProgressRing variant="panel" />
      </div>

      {children && <div className="mt-4 w-full max-w-md">{children}</div>}
    </div>
  );
}
