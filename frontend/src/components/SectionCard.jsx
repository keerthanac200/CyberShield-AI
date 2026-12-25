export default function SectionCard({ children, className = '' }) {
  return (
    <section
      className={`rounded-2xl border border-navy-700/80 bg-navy-900/85 p-5 shadow-lg shadow-black/20 sm:p-6 ${className}`}
    >
      {children}
    </section>
  );
}
