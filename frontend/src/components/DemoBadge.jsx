export default function DemoBadge({ label = 'Demo Data', tone = 'slate', className = '' }) {
  const tones = {
    blue: 'border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]',
    cyan: 'border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]',
    lavender: 'border-[#E4DFF2] bg-[#F4F2FA] text-[#564D7C]',
    amber: 'border-[#EBD9AE] bg-[#FDF8EC] text-[#826016]',
    peach: 'border-[#EBD9AE] bg-[#FDF8EC] text-[#826016]',
    pink: 'border-[#EED0D0] bg-[#FDF2F2] text-[#9B3B3B]',
    red: 'border-[#E6C2C2] bg-[#FAEDED] text-[#872B2B]',
    green: 'border-[#CBE3D7] bg-[#F0F7F4] text-[#246348]',
    slate: 'border-[#E5E9F0] bg-[#F3F5F8] text-[#475569]',
  };

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium leading-tight whitespace-nowrap ${tones[tone] || tones.slate} ${className}`}
    >
      {label}
    </span>
  );
}
