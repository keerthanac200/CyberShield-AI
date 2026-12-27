import CyberShieldLogo from './CyberShieldLogo.jsx';

const SPINNER_CONFIG = {
  fullscreen: { size: 42, stroke: 2.8, radius: 18 },
  panel: { size: 36, stroke: 2.6, radius: 15 },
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
        stroke="#E2E5E9"
        strokeWidth={cfg.stroke}
      />
      <circle
        cx={center}
        cy={center}
        r={cfg.radius}
        fill="none"
        stroke="#1563B1"
        strokeWidth={cfg.stroke}
        strokeLinecap="round"
        strokeDasharray={`${arcLength} ${circumference - arcLength}`}
      />
    </svg>
  );
}

/**
 * Unified branded loading indicator for CyberShield AI.
 * Composition mirrors the approved reference: centered pulsing logo on top,
 * heading & subtitle in the middle, subtle rotating circular ring beneath.
 */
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
        className={`inline-flex items-center gap-2 text-xs font-medium text-[#1563B1] ${className}`}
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
        className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#F8F7F3] px-6 text-center transition-opacity duration-300 ease-out ${className}`}
      >
        <div className="cs-shield-pulse">
          <CyberShieldLogo size={92} decorative />
        </div>

        <div className="mt-5 space-y-1.5">
          <p className="text-[24px] font-bold tracking-[-0.025em] text-[#0A2240]">
            {title.includes('AI') ? (
              <>
                {title.replace(/\s*AI$/, '')}{' '}
                <span className="text-[#1563B1]">AI</span>
              </>
            ) : (
              title
            )}
          </p>
          <p className="text-[13.5px] text-[#697586]">{label}</p>
        </div>

        {description && (
          <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#8892A2]">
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

  // Default: 'panel' variant for Message Analyzer, Screenshot Scanner & async panels
  return (
    <div
      role="status"
      aria-live="polite"
      className={`cs-card flex flex-col items-center justify-center px-6 py-10 text-center ${className}`}
    >
      <div className="cs-shield-pulse">
        <CyberShieldLogo size={68} decorative />
      </div>

      <div className="mt-4 space-y-1">
        {showWordmark && (
          <p className="text-[11px] font-semibold tracking-wide text-[#1563B1] uppercase">
            CyberShield AI
          </p>
        )}
        <p className="text-[15px] font-semibold tracking-[-0.015em] text-[#0A2240]">
          {label}
        </p>
        {description && (
          <p className="mx-auto max-w-md text-xs leading-relaxed text-[#697586]">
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
