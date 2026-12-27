import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <section className="cs-card mx-auto flex max-w-md flex-col items-start space-y-4 p-7">
      <div className="flex h-10 w-10 items-center justify-center rounded-md border border-[#C9D8E8] bg-[#EEF3F9] text-[#315E91]">
        <Compass className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
      </div>
      <div className="space-y-1.5">
        <p className="font-mono text-[11px] font-semibold tracking-wide text-[#315E91] uppercase">
          404 &middot; Not Found
        </p>
        <h2 className="text-xl font-semibold tracking-[-0.015em] text-[#202938]">
          Page not found
        </h2>
        <p className="text-[13px] leading-relaxed text-[#697586]">
          The requested route does not exist in CyberShield AI. Return to the Dashboard to continue.
        </p>
      </div>
      <Link to="/" className="cs-btn-primary h-9 px-4 text-[13px]">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Back to Dashboard</span>
      </Link>
    </section>
  );
}
