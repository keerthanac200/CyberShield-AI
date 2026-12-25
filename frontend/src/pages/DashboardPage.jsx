import { Link, useOutletContext } from 'react-router-dom';
import { ArrowRight, Info, ShieldCheck } from 'lucide-react';
import StatCard from '../components/StatCard.jsx';
import ThreatActivityChart from '../components/ThreatActivityChart.jsx';
import ThreatBreakdownCard from '../components/ThreatBreakdownCard.jsx';
import AlertsTable from '../components/AlertsTable.jsx';
import DemoBadge from '../components/DemoBadge.jsx';
import {
  OVERVIEW_METRICS,
  SECURITY_ALERTS,
  THREAT_ACTIVITY_DATA,
  THREAT_CATEGORIES,
} from '../data/dashboardData.js';

export default function DashboardPage() {
  const outletContext = useOutletContext() || {};
  const searchQuery = outletContext.searchQuery || '';

  return (
    <div className="space-y-6">
      {/* Welcome hero section */}
      <section
        aria-labelledby="welcome-heading"
        className="relative overflow-hidden rounded-2xl border border-navy-700/80 bg-gradient-to-r from-[#0b1933] via-[#0d1f3f] to-[#0a1b36] p-6 shadow-xl shadow-black/25 sm:p-7"
      >
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-cyan-500/12 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute bottom-0 left-1/3 h-40 w-72 rounded-full bg-blue-600/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <DemoBadge label="Stage 3.2 UI Preview" tone="cyan" />
              <DemoBadge label="Placeholder Data Only" tone="amber" />
            </div>
            <h2
              id="welcome-heading"
              className="text-2xl font-bold tracking-tight text-white sm:text-3xl"
            >
              Welcome back, <span className="text-cyan-400">Alex</span>
            </h2>
            <p className="text-sm leading-relaxed text-slate-300">
              Explore the CyberShield AI security operations layout. All metrics,
              chart series, and alerts shown below are static demo entries &mdash; no
              live backend or telemetry stream is connected yet.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/threat-detection"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-cyan-500/20 transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Open Threat Detection</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Transparent demo notice strip */}
        <div className="relative mt-5 flex items-center gap-2 rounded-xl border border-cyan-500/20 bg-navy-950/60 px-3.5 py-2.5 text-xs text-slate-300">
          <Info className="h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
          <span>
            Live API integration will be added in a future stage. Numbers are clearly
            marked as <strong className="font-semibold text-cyan-200">Demo</strong> or{' '}
            <strong className="font-semibold text-amber-200">Sample Data</strong>.
          </span>
        </div>
      </section>

      {/* Four overview KPI cards */}
      <section aria-label="Overview demo metrics">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {OVERVIEW_METRICS.map((metric) => (
            <StatCard key={metric.id} metric={metric} />
          ))}
        </div>
      </section>

      {/* Threat activity chart + category breakdown */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <ThreatActivityChart dataByRange={THREAT_ACTIVITY_DATA} />
        </div>
        <div className="xl:col-span-1">
          <ThreatBreakdownCard categories={THREAT_CATEGORIES} />
        </div>
      </div>

      {/* Recent sample security alerts */}
      <AlertsTable alerts={SECURITY_ALERTS} searchQuery={searchQuery} />
    </div>
  );
}
