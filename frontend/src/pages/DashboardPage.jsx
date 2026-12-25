import { Link, useOutletContext } from 'react-router-dom';
import { ArrowRight, Info, LifeBuoy, RefreshCw, ScanSearch, ShieldCheck } from 'lucide-react';
import StatCard from '../components/StatCard.jsx';
import ThreatActivityChart from '../components/ThreatActivityChart.jsx';
import ThreatBreakdownCard from '../components/ThreatBreakdownCard.jsx';
import AlertsTable from '../components/AlertsTable.jsx';
import DemoBadge from '../components/DemoBadge.jsx';
import BackendStatusBadge from '../components/BackendStatusBadge.jsx';
import { useBackendHealth } from '../hooks/useBackendHealth.js';
import { useLocalSettings } from '../hooks/useLocalSettings.js';
import {
  OVERVIEW_METRICS,
  SECURITY_ALERTS,
  THREAT_ACTIVITY_DATA,
  THREAT_CATEGORIES,
} from '../data/dashboardData.js';

export default function DashboardPage() {
  const outletContext = useOutletContext() || {};
  const searchQuery = outletContext.searchQuery || '';
  const { status, data, error, refresh } = useBackendHealth();
  const { settings } = useLocalSettings();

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
              <DemoBadge label="Stage 4 Integrated" tone="cyan" />
              <DemoBadge label="Metrics Are Demo Data" tone="amber" />
              <BackendStatusBadge showRetry />
            </div>
            <h2
              id="welcome-heading"
              className="text-2xl font-bold tracking-tight text-white sm:text-3xl"
            >
              Welcome back, <span className="text-cyan-400">{settings.displayName}</span>
            </h2>
            <p className="text-sm leading-relaxed text-slate-300">
              Analyze suspicious messages and screenshots or access official cybercrime
              guidance using the live CyberShield AI backend. Overview metrics, charts,
              and alert tables below remain static demo data.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/security-analysis"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-cyan-500/20 transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <ScanSearch className="h-4 w-4" aria-hidden="true" />
              <span>Analyze Message / Image</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/emergency"
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/12 px-4 py-2.5 text-sm font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <LifeBuoy className="h-4 w-4" aria-hidden="true" />
              <span>Emergency Help</span>
            </Link>
            <Link
              to="/threat-detection"
              className="inline-flex items-center gap-2 rounded-xl border border-navy-600 bg-navy-900/70 px-3.5 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-cyan-500/40 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Threat Queue</span>
            </Link>
          </div>
        </div>

        {/* Live backend health & demo data transparency strip */}
        <div className="relative mt-5 flex flex-col gap-2.5 rounded-xl border border-cyan-500/20 bg-navy-950/60 px-3.5 py-2.5 text-xs text-slate-300 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 sm:items-center">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400 sm:mt-0" aria-hidden="true" />
            {status === 'online' && data ? (
              <span>
                Live API healthy (v{data.version}) &bull; AI provider:{' '}
                <strong className="font-semibold text-slate-100">
                  {data.ai_provider_configured ? 'Configured' : 'Rule-based fallback'}
                </strong>{' '}
                &bull; OCR:{' '}
                <strong className="font-semibold text-slate-100">
                  {data.ocr_initialized ? 'Ready' : 'Lazy-load on first scan'}
                </strong>
                . KPIs &amp; charts below are <strong className="font-semibold text-amber-200">Demo Data</strong>.
              </span>
            ) : status === 'checking' ? (
              <span>Checking live backend health status&hellip; KPIs &amp; charts below are Demo Data.</span>
            ) : (
              <span>
                Backend status unavailable{error ? `: ${error}` : '.'} Overview metrics remain{' '}
                <strong className="font-semibold text-amber-200">Demo Data</strong>.
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={refresh}
            disabled={status === 'checking'}
            className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-lg border border-navy-600 bg-navy-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:text-cyan-200 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${status === 'checking' ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Re-check API</span>
          </button>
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
