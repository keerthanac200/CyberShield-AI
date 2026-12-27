export default function SectionCard({ children, className = '' }) {
  return <section className={`cs-card p-5 ${className}`}>{children}</section>;
}
