import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CloudOff,
  Cpu,
  FileBarChart2,
  Gauge,
  GraduationCap,
  Image as ImageIcon,
  ImageUp,
  Info,
  Languages,
  LifeBuoy,
  Link2,
  MessageCircle,
  MessageSquareText,
  MessageSquareWarning,
  RefreshCw,
  ScanSearch,
  Server,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import BackendStatusBadge from '../components/BackendStatusBadge.jsx';
import { useBackendHealth } from '../hooks/useBackendHealth.js';
import { useLocalSettings } from '../hooks/useLocalSettings.js';
import { getReports, getReportSummary } from '../services/cybershieldApi.js';

const QUICK_TOOLS = [
  {
    to: '/security-analysis',
    title: 'Message Analyzer',
    description: 'Check suspicious SMS, email, or WhatsApp text for scam indicators.',
    icon: MessageSquareWarning,
    badge: 'Live API',
    badgeClass: 'border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]',
    iconWrap: 'border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]',
  },
  {
    to: '/security-analysis?tab=screenshot',
    title: 'Screenshot Scanner',
    description: 'Upload a JPG or PNG screenshot for RapidOCR text extraction and review.',
    icon: ImageUp,
    badge: 'Live API',
    badgeClass: 'border-[#E4DFF2] bg-[#F4F2FA] text-[#564D7C]',
    iconWrap: 'border-[#E4DFF2] bg-[#F4F2FA] text-[#564D7C]',
  },
  {
    to: '/url-analyzer',
    title: 'URL Scam Analyzer',
    description: 'Inspect suspicious website links for phishing and spoofing without opening them.',
    icon: Link2,
    badge: 'Live API',
    badgeClass: 'border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]',
    iconWrap: 'border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]',
  },
  {
    to: '/regional-scam-detection',
    title: 'Regional Language Detection',
    description: 'Check English, Telugu, Kannada, Hindi, Tamil, Romanised, and mixed-language messages.',
    icon: Languages,
    badge: 'Live API',
    badgeClass: 'border-[#E4DFF2] bg-[#F4F2FA] text-[#564D7C]',
    iconWrap: 'border-[#E4DFF2] bg-[#F4F2FA] text-[#564D7C]',
  },
  {
    to: '/college-scam-detection',
    title: 'College Scam Detection',
    description: 'Inspect suspicious internship, placement, scholarship, exam, and fee notices.',
    icon: GraduationCap,
    badge: 'Live API',
    badgeClass: 'border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]',
    iconWrap: 'border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]',
  },
  {
    to: '/chatbot',
    title: 'AI Safety Chatbot',
    description: 'Ask questions about scams, OTP safety, suspicious links, and online fraud.',
    icon: MessageCircle,
    badge: 'Live API',
    badgeClass: 'border-[#E4DFF2] bg-[#F4F2FA] text-[#564D7C]',
    iconWrap: 'border-[#E4DFF2] bg-[#F4F2FA] text-[#564D7C]',
  },
  {
    to: '/reports',
    title: 'Saved Reports',
    description: 'Browse, filter, inspect, and manage saved analysis reports.',
    icon: FileBarChart2,
    badge: 'Live Data',
    badgeClass: 'border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]',
    iconWrap: 'border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]',
  },
  {
    to: '/emergency',
    title: 'Emergency Help (1930)',
    description: 'Official cybercrime helpline, reporting portal, and recovery steps.',
    icon: LifeBuoy,
    badge: 'Verified',
    badgeClass: 'border-[#CBE3D7] bg-[#F0F7F4] text-[#246348]',
    iconWrap: 'border-[#E5E9F0] bg-[#F3F5F8] text-[#334155]',
  },
];

const TYPE_META = {
  message: {
    label: 'Message Analysis',
    icon: MessageSquareText,
    iconWrap: 'border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]',
  },
  screenshot: {
    label: 'Screenshot Analysis',
    icon: ImageIcon,
    iconWrap: 'border-[#E4DFF2] bg-[#F4F2FA] text-[#564D7C]',
  },
  url: {
    label: 'URL Analysis',
    icon: Link2,
    iconWrap: 'border-[#E5E9F0] bg-[#F3F5F8] text-[#334155]',
  },
};

function getRiskStyle(risk) {
  const value = String(risk || '').toLowerCase();
  if (value.includes('critical')) {
    return {
      label: risk || 'Critical',
      className: 'border-[#E6C2C2] bg-[#FAEDED] text-[#872B2B]',
      icon: ShieldAlert,
    };
  }
  if (value.includes('high')) {
    return {
      label: risk || 'High',
      className: 'border-[#EED0D0] bg-[#FDF2F2] text-[#9B3B3B]',
      icon: AlertTriangle,
    };
  }
  if (value.includes('medium')) {
    return {
      label: risk || 'Medium',
      className: 'border-[#EBD9AE] bg-[#FDF8EC] text-[#826016]',
      icon: AlertCircle,
    };
  }
  if (value.includes('low')) {
    return {
      label: risk || 'Low',
      className: 'border-[#CBE3D7] bg-[#F0F7F4] text-[#246348]',
      icon: ShieldCheck,
    };
  }
  return {
    label: risk || 'Unknown',
    className: 'border-[#E5E9F0] bg-[#F3F5F8] text-[#475569]',
    icon: Info,
  };
}

function formatDate(value) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function normalizeAverageScore(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round(value);
}

function classifyReportsError(err) {
  const status = typeof err?.status === 'number' ? err.status : null;
  const fallbackMessage =
    err?.message || 'Unable to fetch saved reports from the backend right now.';

  if (status === 401) {
    return {
      kind: 'http',
      status,
      title: 'Authentication required',
      summary: 'Authentication required (HTTP 401)',
      message:
        err?.message ||
        'Your session could not be authenticated. Please refresh to start a new session.',
    };
  }

  if (status === 404) {
    return {
      kind: 'http',
      status,
      title: 'Reports endpoint not found',
      summary: 'Reports API not found (HTTP 404)',
      message:
        err?.message || 'The requested reports endpoint was not found on the backend.',
    };
  }

  if (status === 500) {
    return {
      kind: 'http',
      status,
      title: 'Backend server error',
      summary: 'Server error (HTTP 500)',
      message:
        err?.message || 'The backend encountered an internal server error.',
    };
  }

  if (status === 503) {
    return {
      kind: 'http',
      status,
      title: 'Service temporarily unavailable',
      summary: 'Service unavailable (HTTP 503)',
      message:
        err?.message || 'The backend service is temporarily unavailable.',
    };
  }

  if (status !== null) {
    return {
      kind: 'http',
      status,
      title: `Reports API error (HTTP ${status})`,
      summary: `API error (HTTP ${status})`,
      message: fallbackMessage,
    };
  }

  if (err?.code === 'timeout') {
    return {
      kind: 'timeout',
      status: null,
      title: 'Reports request timed out',
      summary: 'Request timed out',
      message:
        err?.message || 'The server took too long to respond. Please try again.',
    };
  }

  return {
    kind: 'network',
    status: null,
    title: 'Unable to reach reports server',
    summary: 'Could not reach reports API',
    message: fallbackMessage,
  };
}

export default function DashboardPage() {
  const { status, data, error: healthError, refresh: refreshHealth } = useBackendHealth();
  const { settings } = useLocalSettings();

  const [recentReports, setRecentReports] = useState([]);
  const [totalReports, setTotalReports] = useState(null);
  const [averageRiskScore, setAverageRiskScore] = useState(null);
  const [summaryError, setSummaryError] = useState(false);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [reportsError, setReportsError] = useState(null);
  const abortRef = useRef(null);

  const loadDashboardData = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setReportsLoading(true);
    setReportsError(null);
    setSummaryError(false);

    try {
      const [listResult, summaryResult] = await Promise.allSettled([
        getReports({ page: 1, pageSize: 4, signal: controller.signal }),
        getReportSummary({ signal: controller.signal }),
      ]);

      if (controller.signal.aborted) return;

      if (summaryResult.status === 'fulfilled') {
        setAverageRiskScore(
          normalizeAverageScore(summaryResult.value?.average_risk_score)
        );
        setSummaryError(false);
      } else if (summaryResult.reason?.code !== 'aborted') {
        setAverageRiskScore(null);
        setSummaryError(true);
      }

      if (listResult.status === 'fulfilled') {
        const res = listResult.value;
        const items = Array.isArray(res)
          ? res
          : res?.items ?? res?.reports ?? [];
        setRecentReports(items.slice(0, 4));
        if (summaryResult.status === 'fulfilled' && summaryResult.value?.total_reports !== undefined) {
          setTotalReports(summaryResult.value.total_reports);
        } else {
          setTotalReports(res?.total ?? items.length);
        }
      } else if (listResult.reason?.code !== 'aborted') {
        setRecentReports([]);
        setTotalReports(null);
        setReportsError(classifyReportsError(listResult.reason));
      }
    } catch (err) {
      if (controller.signal.aborted || err?.code === 'aborted') return;
      setRecentReports([]);
      setTotalReports(null);
      setAverageRiskScore(null);
      setSummaryError(true);
      setReportsError(classifyReportsError(err));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setReportsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadDashboardData();
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [loadDashboardData]);

  const handleRefreshAll = () => {
    refreshHealth();
    loadDashboardData();
  };

  return (
    <div className="space-y-7">
      {/* Clean Page Header */}
      <section
        aria-labelledby="welcome-heading"
        className="flex flex-col gap-4 border-b border-[#E5E9F0] pb-5 lg:flex-row lg:items-end lg:justify-between"
      >
        <div className="max-w-2xl space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="welcome-heading"
              className="text-[24px] font-semibold tracking-[-0.02em] text-[#1E2430]"
            >
              Welcome back, {settings.displayName}
            </h2>
            <BackendStatusBadge showRetry />
          </div>
          <p className="text-[13.5px] leading-relaxed text-[#64748B]">
            Analyze suspicious messages and screenshots, review saved reports from your
            backend, and access verified cybercrime response resources.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/security-analysis" className="cs-btn-primary h-9 px-4 text-[13px]">
            <ScanSearch className="h-4 w-4" aria-hidden="true" />
            <span>Analyze Message / Image</span>
          </Link>
          <Link to="/emergency" className="cs-btn-secondary h-9 px-3.5 text-[13px]">
            <LifeBuoy className="h-4 w-4 text-[#2E5E96]" aria-hidden="true" />
            <span>Emergency Help</span>
          </Link>
          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={status === 'checking' || reportsLoading}
            className="cs-btn-secondary h-9 w-9 px-0"
            title="Refresh live backend status and reports"
            aria-label="Refresh dashboard data"
          >
            <RefreshCw
              className={`h-4 w-4 text-[#475569] ${
                status === 'checking' || reportsLoading ? 'animate-spin' : ''
              }`}
              aria-hidden="true"
            />
          </button>
        </div>
      </section>

      {/* Live Backend Overview Strip (Strictly real backend data only) */}
      <section aria-label="Live backend status and report total" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="cs-card flex items-center justify-between gap-4 p-5">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-[#64748B]">Total Saved Reports</p>
            {reportsLoading ? (
              <div className="mt-1.5 h-8 w-16 animate-pulse rounded bg-[#EDF0F5]" />
            ) : reportsError || totalReports === null ? (
              <p className="text-[14px] font-semibold text-[#872B2B]">Unavailable</p>
            ) : (
              <p className="text-[30px] font-semibold leading-none tracking-[-0.02em] text-[#1E2430] tabular-nums">
                {totalReports}
              </p>
            )}
            <p className="text-[11.5px] leading-snug text-[#64748B]">
              {reportsError
                ? reportsError.summary
                : 'Actual count from backend storage'}
            </p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]">
            <FileBarChart2 className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
          </div>
        </div>

        <div className="cs-card flex items-center justify-between gap-4 p-5">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-[#64748B]">Average Risk Score</p>
            {reportsLoading ? (
              <div className="mt-1.5 h-8 w-20 animate-pulse rounded bg-[#EDF0F5]" />
            ) : summaryError ? (
              <p className="text-[14px] font-semibold text-[#872B2B]">Unavailable</p>
            ) : averageRiskScore === null ? (
              <p className="text-[30px] font-semibold leading-none tracking-[-0.02em] text-[#64748B] tabular-nums">
                —
              </p>
            ) : (
              <p className="flex items-baseline gap-1">
                <span className="text-[30px] font-semibold leading-none tracking-[-0.02em] text-[#1E2430] tabular-nums">
                  {averageRiskScore}
                </span>
                <span className="text-xs font-medium text-[#64748B]">/ 100</span>
              </p>
            )}
            <p className="text-[11.5px] leading-snug text-[#64748B]">
              {summaryError
                ? 'Could not load report summary'
                : averageRiskScore === null
                ? 'No scored reports yet'
                : 'Across saved backend reports'}
            </p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#EBD9AE] bg-[#FDF8EC] text-[#826016]">
            <Gauge className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
          </div>
        </div>

        <div className="cs-card flex items-center justify-between gap-4 p-5">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-[#64748B]">Backend API Status</p>
            {status === 'checking' ? (
              <div className="mt-1.5 h-6 w-28 animate-pulse rounded bg-[#EDF0F5]" />
            ) : (
              <p
                className={`text-[19px] font-semibold leading-tight tracking-[-0.015em] ${
                  status === 'online' ? 'text-[#246348]' : 'text-[#872B2B]'
                }`}
              >
                {status === 'online' ? 'Operational' : 'Unreachable'}
              </p>
            )}
            <p className="text-[11.5px] leading-snug text-[#64748B]">
              {status === 'online' && data?.version
                ? `Backend version v${data.version}`
                : status === 'checking'
                ? 'Checking /health endpoint...'
                : healthError || 'Check connectivity and retry'}
            </p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E5E9F0] bg-[#F3F5F8] text-[#475569]">
            <Server className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
          </div>
        </div>

        <div className="cs-card flex items-center justify-between gap-4 p-5">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-[#64748B]">Analysis Engines</p>
            {status === 'checking' ? (
              <div className="mt-1.5 h-6 w-32 animate-pulse rounded bg-[#EDF0F5]" />
            ) : status === 'online' && data ? (
              <>
                <p className="text-[17px] font-semibold leading-tight text-[#1E2430]">
                  {data.ai_provider_configured ? 'Gemini AI Ready' : 'Rule-Based Mode'}
                </p>
                <p className="text-[11.5px] leading-snug text-[#64748B]">
                  OCR: {data.ocr_initialized ? 'Initialized' : 'Loads on first scan'}
                </p>
              </>
            ) : (
              <>
                <p className="text-[17px] font-semibold leading-tight text-[#64748B]">
                  Status Unavailable
                </p>
                <p className="text-[11.5px] leading-snug text-[#94A3B8]">
                  Waiting for backend connection
                </p>
              </>
            )}
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E4DFF2] bg-[#F4F2FA] text-[#564D7C]">
            <Cpu className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
          </div>
        </div>
      </section>

      {/* Quick Tools */}
      <section aria-labelledby="quick-tools-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3
            id="quick-tools-heading"
            className="text-[15px] font-semibold tracking-[-0.01em] text-[#1E2430]"
          >
            Quick Safety Tools
          </h3>
          <span className="text-xs text-[#64748B]">Live CyberShield AI features</span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {QUICK_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <Link
                key={tool.title}
                to={tool.to}
                className="group cs-card flex flex-col justify-between gap-4 p-5 transition-all duration-150 hover:border-[#C5D4E5] hover:shadow-[0_6px_18px_rgba(15,23,42,0.06)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-lg border ${tool.iconWrap}`}
                    >
                      <Icon className="h-4.5 w-4.5" strokeWidth={1.8} aria-hidden="true" />
                    </div>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[10.5px] font-medium ${tool.badgeClass}`}
                    >
                      {tool.badge}
                    </span>
                  </div>

                  <div>
                    <h4 className="text-[14px] font-semibold text-[#1E2430]">
                      {tool.title}
                    </h4>
                    <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                      {tool.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 text-xs font-medium text-[#2E5E96]">
                  <span>Open</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recent Saved Reports (Live backend data only) */}
      <section aria-labelledby="recent-reports-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3
              id="recent-reports-heading"
              className="text-[15px] font-semibold tracking-[-0.01em] text-[#1E2430]"
            >
              Recent Saved Reports
            </h3>
            <p className="text-xs text-[#64748B]">
              Latest analysis records returned by your backend API
            </p>
          </div>
          <Link to="/reports" className="cs-btn-secondary h-8.5 px-3.5 text-xs">
            <span>View all reports</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {reportsLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[0, 1].map((idx) => (
              <div key={idx} className="cs-card space-y-3 p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 animate-pulse rounded-lg bg-[#EDF0F5]" />
                    <div className="space-y-1.5">
                      <div className="h-3.5 w-32 animate-pulse rounded bg-[#E5E9F0]" />
                      <div className="h-2.5 w-24 animate-pulse rounded bg-[#EDF0F5]" />
                    </div>
                  </div>
                  <div className="h-5 w-16 animate-pulse rounded-md bg-[#EDF0F5]" />
                </div>
                <div className="h-3 w-4/5 animate-pulse rounded bg-[#EDF0F5]" />
              </div>
            ))}
          </div>
        ) : reportsError ? (
          <div
            role="alert"
            className="flex flex-col items-center justify-center rounded-xl border border-[#E6C2C2] bg-[#FAEDED]/70 px-6 py-10 text-center"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#E6C2C2] bg-white text-[#872B2B]">
              {reportsError.kind === 'network' ? (
                <CloudOff className="h-5 w-5" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <h4 className="mt-3 text-sm font-semibold text-[#7A2727]">
              {reportsError.title}
            </h4>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-[#8C4343]">
              {reportsError.message}
            </p>
            <button
              type="button"
              onClick={loadDashboardData}
              className="cs-btn-secondary mt-4 h-8.5 px-3.5 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : recentReports.length === 0 ? (
          <div className="cs-card flex flex-col items-center justify-center px-6 py-11 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]">
              <FileBarChart2 className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <h4 className="mt-3.5 text-[15px] font-semibold text-[#1E2430]">
              No saved reports yet
            </h4>
            <p className="mt-1 max-w-md text-[13px] leading-relaxed text-[#64748B]">
              Run your first message or screenshot analysis to create a real report saved
              in the backend.
            </p>
            <Link to="/security-analysis" className="cs-btn-primary mt-4 h-9 px-4 text-[13px]">
              <ScanSearch className="h-4 w-4" aria-hidden="true" />
              <span>Start Security Analysis</span>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {recentReports.map((report) => {
              const typeMeta = TYPE_META[String(report.analysis_type || '').toLowerCase()] || {
                label: report.analysis_type || 'Security Analysis',
                icon: FileBarChart2,
                iconWrap: 'border-[#E5E9F0] bg-[#F3F5F8] text-[#334155]',
              };
              const risk = getRiskStyle(report.risk_level);
              const TypeIcon = typeMeta.icon;
              const RiskIcon = risk.icon;

              return (
                <Link
                  key={report.id}
                  to="/reports"
                  className="cs-card flex flex-col gap-3 p-5 transition-all duration-150 hover:border-[#C5D4E5] hover:shadow-[0_6px_18px_rgba(15,23,42,0.06)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${typeMeta.iconWrap}`}
                      >
                        <TypeIcon className="h-4.5 w-4.5" strokeWidth={1.8} aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-semibold text-[#1E2430]">
                          {typeMeta.label}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 text-[11.5px] text-[#64748B]">
                          <CalendarClock className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{formatDate(report.created_at)}</span>
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize ${risk.className}`}
                    >
                      <RiskIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                      {risk.label}
                    </span>
                  </div>

                  <p className="line-clamp-2 break-words rounded-lg border border-[#EDF0F5] bg-[#F8F9FB] px-3 py-2 text-[12.5px] leading-relaxed text-[#475569]">
                    {report.target_summary || 'No target summary available'}
                  </p>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
