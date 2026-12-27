export default function DemoBadge({ label = 'Demo Data', tone = 'amber', className = '' }) {
  const tones = {
    blue: 'border-[#C9D8E8] bg-[#EEF3F9] text-[#315E91]',
    cyan: 'border-[#C9D8E8] bg-[#EEF3F9] text-[#315E91]',
    amber: 'border-[#EAD9AE] bg-[#FCF8EC] text-[#8C6214]',
    green: 'border-[#C5E0D0] bg-[#F1F8F4] text-[#1D6B48]',
    slate: 'border-[#E6E5DF] bg-[#F3F1EB] text-[#4B5565]',
  };

  return (
    <span
      className={`inline-flex items-center rounded-[4px] border px-1.5 py-0.5 text-[11px] font-medium leading-none whitespace-nowrap ${tones[tone] || tones.slate} ${className}`}
    >
      {label}
    </span>
  );
}
