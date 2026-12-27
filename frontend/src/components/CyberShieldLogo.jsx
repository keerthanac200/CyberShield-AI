/**
 * Reusable CyberShield AI logo rendered from /cybershield-logo.svg
 * (dark navy shield, white padlock, and blue orbital swoosh; transparent bg).
 * Preserves exact 120:104 aspect ratio so the orbital swoosh never clips.
 *
 * Variants:
 * - 'emblem'     : standalone shield-and-swoosh mark (default)
 * - 'compact'    : tighter mark suited for collapsed rails & small badges
 * - 'horizontal' : mark paired with the CyberShield AI wordmark
 */
const ASPECT_RATIO = 120 / 104;

export default function CyberShieldLogo({
  variant = 'emblem',
  size = 34,
  subtitle = '',
  showDivider = false,
  className = '',
  alt = 'CyberShield AI',
  decorative = false,
}) {
  const height = variant === 'compact' ? Math.min(size, 30) : size;
  const width = Math.round(height * ASPECT_RATIO);

  const mark = (
    <img
      src="/cybershield-logo.svg"
      width={width}
      height={height}
      alt={variant === 'horizontal' || decorative ? '' : alt}
      aria-hidden={variant === 'horizontal' || decorative ? 'true' : undefined}
      draggable={false}
      style={{ width, height }}
      className={`select-none shrink-0 object-contain ${variant === 'horizontal' ? '' : className}`}
    />
  );

  if (variant !== 'horizontal') {
    return mark;
  }

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      {mark}
      {showDivider && (
        <span className="h-6 w-px shrink-0 bg-[#D4D8DF]" aria-hidden="true" />
      )}
      <span className="leading-tight">
        <span className="block text-[14.5px] font-bold tracking-[-0.02em] text-[#0A2240] whitespace-nowrap">
          CyberShield <span className="text-[#1563B1]">AI</span>
        </span>
        {subtitle && (
          <span className="block text-[10.5px] font-normal text-[#697586] whitespace-nowrap">
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
}
