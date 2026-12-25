export default function DemoBadge({ label = 'Demo Data', tone = 'cyan', className = '' }) {
  const tones = {
    cyan: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300',
    blue: 'border-blue-500/30 bg-blue-500/10 text-blue-300',
    amber: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    slate: 'border-slate-600/50 bg-slate-800/70 text-slate-300',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium tracking-wide whitespace-nowrap ${tones[tone] || tones.cyan} ${className}`}
    >
      {label}
    </span>
  );
}
