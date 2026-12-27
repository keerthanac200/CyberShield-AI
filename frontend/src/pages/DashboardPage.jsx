import { Link, useOutletContext } from 'react-router-dom';
import {
  ArrowRight,
  ImageUp,
  Info,
  LifeBuoy,
  MessageSquareWarning,
  RefreshCw,
  ScanSearch,
} from 'lucide-react';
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

const TREND_COLORS = {
  positive: 'text-[#1D6B48]',
  warning: 'text-[#8C6214]',
  neutral: 'text-[#697586]',
};

const QUICK_TOOLS = [
  {
    to: '/security-analysis',
    title: 'Message Analyzer',
    description: 'Check suspicious SMS, email, or WhatsApp text for scam indicators.',
    icon: MessageSquareWarning,
    badge: 'Live API',
    badgeTone: 'green',
  },
  {
    to: '/security-analysis',
    title: 'Screenshot Scanner',
    description: 'Upload a JPG or PNG screenshot for RapidOCR text extraction and review.',
    icon: ImageUp,
    badge: 'Live API',
    badgeTone: 'green',
  },
  {
    to: '/emergency',
    title: 'Emergency Help (1930)',
    description: 'Official cybercrime helpline, reporting portal, and incident action plan.',
    icon: LifeBuoy,
    badge: 'Verified',
    badgeTone: 'blue',
  },
];

export default function DashboardPage() {
  const outletContext = useOutletContext() || {};
  const searchQuery = outletContext.searchQuery || '';
  const { status, data, error, refresh } = useBackendHealth();
  const { settings } = useLocalSettings();

  return (
    <div className="space-y-7">
      {/* Top heading row */}
      <section
        aria-labelledby="welcome-heading"
        className="flex flex-col gap-4 border-b border-[#E6E5DF] pb-5 lg:flex-row lg:items-end lg:justify-between"
      >
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="welcome-heading"
              className="text-[24px] font-semibold tracking-[-0.02em] text-[#202938]"
            >
              Welcome back, {settings.displayName}
            </h2>
            <BackendStatusBadge showRetry />
          </div>
          <p className="max-w-2xl text-[13.5px] leading-relaxed text-[#697586]">
            Access live scam analysis and verified cybercrime response resources below.
            Overview telemetry, charts, and alert entries are clearly marked as sample data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/security-analysis" className="cs-btn-primary h-9 px-3.5 text-[13px]">
            <ScanSearch className="h-4 w-4" aria-hidden="true" />
            <span>Analyze Message / Image</span>
          </Link>
          <Link to="/emergency" className="cs-btn-secondary h-9 px-3.5 text-[13px]">
            <LifeBuoy className="h-4 w-4 text-[#315E91]" aria-hidden="true" />
            <span>Emergency Help</span>
          </Link>
        </div>
      </section>

      {/* Live backend status bar + quick launch */}
      <section aria-label="Live platform tools and backend status" className="space-y-3">
        <div className="cs-card overflow-hidden">
          {/* Live health status strip */}
          <div className="flex flex-col gap-2.5 border-b border-[#EEEDE8] bg-[#EEF3F9]/60 px-4 py-2.5 text-xs text-[#202938] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2 sm:items-center">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#315E91] sm:mt-0" aria-hidden="true" />
              {status === 'online' && data ? (
                <span className="leading-relaxed">
                  <strong className="font-semibold">Live backend operational</strong>{' '}
                  <span className="font-mono text-[11px] text-[#4B5565]">(v{data.version})</span>
                  <span className="mx-1.5 text-[#C9D8E8]">&middot;</span>
                  AI provider:{' '}
                  <strong className="font-medium">
                    {data.ai_provider_configured ? 'Gemini configured' : 'Rule-based fallback'}
                  </strong>
                  <span className="mx-1.5 text-[#C9D8E8]">&middot;</span>
                  OCR:{' '}
                  <strong className="font-medium">
                    {data.ocr_initialized ? 'Ready' : 'Initializes on first scan'}
                  </strong>
                </span>
              ) : status === 'checking' ? (
                <span className="text-[#4B5565]">Checking live backend health endpoint&hellip;</span>
              ) : (
                <span className="text-[#7A1E1E]">
                  Live backend unreachable{error ? `: ${error}` : '.'} Analysis and emergency calls require connectivity.
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={refresh}
              disabled={status === 'checking'}
              className="cs-btn-secondary h-7 w-fit shrink-0 px-2.5 text-[11.5px]"
            >
              <RefreshCw
                className={`h-3 w-3 ${status === 'checking' ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Re-check API</span>
            </button>
          </div>

          {/* 3-column live tool quick navigation */}
          <div className="grid grid-cols-1 divide-y divide-[#EEEDE8] md:grid-cols-3 md:divide-x md:divide-y-0">
            {QUICK_TOOLS.map((tool) => {
              const Icon = tool.icon;
              return (
                <Link
                  key={tool.title}
                  to={tool.to}
                  className="group flex items-start justify-between gap-3 p-4 transition-colors hover:bg-[#F8F7F3] focus:outline-none focus-visible:bg-[#EEF3F9]"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Icon className="h-4 w-4 shrink-0 text-[#315E91]" strokeWidth={1.85} aria-hidden="true" />
                      <span className="text-[13.5px] font-semibold text-[#202938]">
                        {tool.title}
                      </span>
                      <DemoBadge label={tool.badge} tone={tool.badgeTone} />
                    </div>
                    <p className="text-xs leading-relaxed text-[#697586]">
                      {tool.description}
                    </p>
                  </div>
                  <ArrowRight
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#8892A2] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#315E91]"
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Clearly demarcated Sample / Demo Telemetry section */}
      <section aria-labelledby="demo-telemetry-heading" className="space-y-4">
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              id="demo-telemetry-heading"
              className="text-sm font-semibold tracking-[-0.01em] text-[#202938]"
            >
              Security Overview
            </h3>
            <DemoBadge label="Sample / Demo Data" tone="amber" />
          </div>
          <p className="text-xs text-[#697586]">
            Static placeholder metrics for layout preview &mdash; not live security monitoring.
          </p>
        </div>

        {/* Unified hairline-divided KPI bar */}
        <div className="cs-card grid grid-cols-1 divide-y divide-[#EEEDE8] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          {OVERVIEW_METRICS.map((metric, idx) => (
            <div
              key={metric.id}
              className={`p-4 sm:p-5 ${
                idx < 2 ? 'sm:border-b sm:border-[#EEEDE8] lg:border-b-0' : ''
              } ${idx % 2 === 0 ? 'sm:border-r sm:border-[#EEEDE8] lg:border-r-0' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[#697586]">
                  {metric.label}
                </span>
                <DemoBadge label={metric.badgeLabel || 'Demo'} tone="slate" />
              </div>
              <p className="mt-2.5 text-[28px] font-semibold tracking-[-0.02em] text-[#202938] tabular-nums leading-none">
                {metric.value}
              </p>
              <div className="mt-2.5 flex items-center justify-between gap-2 text-[11.5px]">
                <span className="text-[#697586]">{metric.sublabel}</span>
                <span className={`font-medium ${TREND_COLORS[metric.trendTone] || TREND_COLORS.neutral}`}>
                  {metric.trend.replace(' sample ', ' ').replace(' placeholder ', ' ')}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Activity chart + category breakdown */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <div className="xl:col-span-2">
            <ThreatActivityChart dataByRange={THREAT_ACTIVITY_DATA} />
          </div>
          <div className="xl:col-span-1">
            <ThreatBreakdownCard categories={THREAT_CATEGORIES} />
          </div>
        </div>

        {/* Recent sample security alerts */}
        <AlertsTable alerts={SECURITY_ALERTS} searchQuery={searchQuery} />
      </section>
    </div>
  );
}
