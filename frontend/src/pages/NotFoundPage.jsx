import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <section className="mx-auto flex max-w-lg flex-col items-start space-y-5 rounded-2xl border border-navy-700/80 bg-navy-900/85 p-8 shadow-lg shadow-black/20">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-500/12 text-cyan-400 ring-1 ring-cyan-500/25">
        <Compass className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
          404 Error
        </p>
        <h2 className="text-2xl font-bold tracking-tight text-white">
          Page not found
        </h2>
        <p className="text-sm text-slate-400">
          The requested route does not exist in this dashboard preview.
        </p>
      </div>
      <Link
        to="/"
        className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Back to Dashboard</span>
      </Link>
    </section>
  );
}
