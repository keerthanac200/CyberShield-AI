import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  ClipboardCheck,
  Cpu,
  ImageUp,
  Info,
  Layers,
  Link2,
  MessageSquareText,
  MessageSquareWarning,
  RefreshCw,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import StatePanel from '../components/StatePanel.jsx';
import SectionCard from '../components/SectionCard.jsx';
import BackendStatusBadge from '../components/BackendStatusBadge.jsx';
import MessageAnalyzerPanel from '../components/MessageAnalyzerPanel.jsx';
import ScreenshotAnalyzerPanel from '../components/ScreenshotAnalyzerPanel.jsx';
import { getReports, getReportSummary } from '../services/cybershieldApi.js';
import { ANALYSIS_EXPLAINERS } from '../data/pagesData.js';

const EXPLAINER_ICONS = {
  Layers,
  Cpu,
  ClipboardCheck,
};

const ANALYSIS_GROUPS = [
  {
    id: 'message',
    label: 'Message Analysis',
    icon: MessageSquareText,
    iconWrap: 'border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]',
    description: 'Saved SMS, email, WhatsApp, and text scam analyses.',
  },
  {
    id: 'screenshot',
    label: 'Screenshot Analysis',
    icon: ImageUp,
    iconWrap: 'border-[#E4DFF2] bg-[#F4F2FA] text-[#564D7C]',
    description: 'Saved screenshot OCR and scam analyses.',
  },
  {
    id: 'url',
    label: 'URL Analysis',
    icon: Link2,
    iconWrap: 'border-[#E5E9F0] bg-[#F3F5F8] text-[#334155]',
    description: 'Saved link phishing and spoofing inspections.',
  },
];

const RISK_LEVELS = [
  {
    key: 'critical',
    label: 'Critical',
    bar: 'bg-[#B84A4A]',
    dot: 'bg-[#B84A4A]',
    badge: 'border-[#E6C2C2] bg-[#FAEDED] text-[#872B2B]',
    icon: ShieldAlert,
  },
  {
    key: 'high',
    label: 'High',
    bar: 'bg-[#C46060]',
    dot: 'bg-[#C46060]',
    badge: 'border-[#EED0D0] bg-[#FDF2F2] text-[#9B3B3B]',
    icon: AlertTriangle,
  },
  {
    key: 'medium',
    label: 'Medium',
    bar: 'bg-[#C29638]',
    dot: 'bg-[#C29638]',
    badge: 'border-[#EBD9AE] bg-[#FDF8EC] text-[#826016]',
    icon: AlertCircle,
  },
  {
    key: 'low',
    label: 'Low',
    bar: 'bg-[#3F8F6B]',
    dot: 'bg-[#3F8F6B]',
    badge: 'border-[#CBE3D7] bg-[#F0F7F4] text-[#246348]',
    icon: ShieldCheck,
  },
];

function getRiskMeta(level) {
  const normalized = String(level || '').toLowerCase();
  const match = RISK_LEVELS.find((item) => item.key === normalized);
  return (
    match || {
      key: 'unknown',
      label: level || 'Unknown',
      bar: 'bg-[#94A3B8]',
      dot: 'bg-[#94A3B8]',
      badge: 'border-[#E5E9F0] bg-[#F3F5F8] text-[#475569]',
      icon: Info,
    }
  );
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

function readMapCount(map, key) {
  if (!map || typeof map !== 'object') return 0;
  const direct = map[key];
  if (typeof direct === 'number' && !Number.isNaN(direct)) return direct;
  const match = Object.keys(map).find((k) => k.toLowerCase() === key.toLowerCase());
  const val = match ? map[match] : 0;
  return typeof val === 'number' && !Number.isNaN(val) ? val : 0;
}

function readRiskCounts(summaryObj) {
  const byRisk = summaryObj?.by_risk_level;
  return {
    critical: readMapCount(byRisk, 'critical'),
    high: readMapCount(byRisk, 'high'),
    medium: readMapCount(byRisk, 'medium'),
    low: readMapCount(byRisk, 'low'),
    unclassified: readMapCount(byRisk, 'unclassified'),
  };
}

export default function SecurityAnalysisPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedGroupId, setSelectedGroupId] = useState('message');
  const [prefilledMessage, setPrefilledMessage] = useState('');

  const [reports, setReports] = useState([]);
  const [summary, setSummary] = useState(null);
  const [typeSummaries, setTypeSummaries] = useState({});
  const [reportsLoading, setReportsLoading] = useState(true);
  const [reportsError, setReportsError] = useState('');
  const [recentReportsError, setRecentReportsError] = useState(false);
  const abortRef = useRef(null);

  const rawTab = searchParams.get('tab');
  const analyzerTab = rawTab === 'screenshot' ? 'screenshot' : 'message';

  function handleTabChange(nextTab) {
    setSearchParams({ tab: nextTab }, { replace: true });
  }

  function handleSwitchToMessageAnalyzer(extractedText = '') {
    setPrefilledMessage(extractedText || '');
    handleTabChange('message');
  }

  const loadAnalysisOverview = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setReportsLoading(true);
    setReportsError('');
    setRecentReportsError(false);

    try {
      const [
        listResult,
        summaryResult,
        messageSummaryResult,
        screenshotSummaryResult,
        urlSummaryResult,
      ] = await Promise.allSettled([
        getReports({ page: 1, pageSize: 50, signal: controller.signal }),
        getReportSummary({ signal: controller.signal }),
        getReportSummary({ analysisType: 'message', signal: controller.signal }),
        getReportSummary({ analysisType: 'screenshot', signal: controller.signal }),
        getReportSummary({ analysisType: 'url', signal: controller.signal }),
      ]);

      if (controller.signal.aborted) return;

      const listOk = listResult.status === 'fulfilled';
      const summaryOk = summaryResult.status === 'fulfilled';

      if (listOk) {
        const res = listResult.value;
        const items = Array.isArray(res) ? res : res?.items ?? res?.reports ?? [];
        setReports(items);
        setRecentReportsError(false);
      } else {
        setReports([]);
        if (listResult.reason?.code !== 'aborted') {
          setRecentReportsError(true);
        }
      }

      if (summaryOk) {
        setSummary(summaryResult.value || null);
      } else {
        setSummary(null);
      }

      setTypeSummaries({
        message: messageSummaryResult.status === 'fulfilled' ? messageSummaryResult.value : null,
        screenshot:
          screenshotSummaryResult.status === 'fulfilled' ? screenshotSummaryResult.value : null,
        url: urlSummaryResult.status === 'fulfilled' ? urlSummaryResult.value : null,
      });

      if (!listOk && !summaryOk) {
        const failure =
          summaryResult.reason?.code !== 'aborted' ? summaryResult.reason : listResult.reason;
        if (failure?.code !== 'aborted') {
          setReportsError(
            failure?.message ||
              'Unable to fetch saved analysis summary from the backend right now.'
          );
        }
      }
    } catch (err) {
      if (controller.signal.aborted || err?.code === 'aborted') return;
      setReports([]);
      setSummary(null);
      setTypeSummaries({});
      setRecentReportsError(true);
      setReportsError(err?.message || 'Unable to load analysis overview.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setReportsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadAnalysisOverview();
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [loadAnalysisOverview]);

  const groupedOverview = useMemo(() => {
    const getTimestamp = (value) => {
      if (!value) return 0;
      const ms = new Date(value).getTime();
      return Number.isNaN(ms) ? 0 : ms;
    };

    const byType = summary?.by_type;

    return ANALYSIS_GROUPS.map((group) => {
      const items = reports.filter(
        (report) => String(report.analysis_type || '').toLowerCase() === group.id
      );
      const recent = [...items]
        .sort((a, b) => getTimestamp(b.created_at) - getTimestamp(a.created_at))
        .slice(0, 3);

      const typeSummary = typeSummaries[group.id] || null;
      const count =
        typeof typeSummary?.total_reports === 'number'
          ? typeSummary.total_reports
          : readMapCount(byType, group.id);
      const avgRiskScore = normalizeAverageScore(typeSummary?.average_risk_score);
      const riskCounts = typeSummary ? readRiskCounts(typeSummary) : null;

      return {
        ...group,
        items,
        count,
        avgRiskScore,
        riskCounts,
        recent,
      };
    });
  }, [reports, summary, typeSummaries]);

  const hasOverallSummary = Boolean(summary && typeof summary === 'object');
  const hasOverallRiskBreakdown = Boolean(
    summary?.by_risk_level && typeof summary.by_risk_level === 'object'
  );
  const overallRiskCounts = useMemo(
    () => (hasOverallRiskBreakdown ? readRiskCounts(summary) : null),
    [hasOverallRiskBreakdown, summary]
  );
  const overallAvgRiskScore = normalizeAverageScore(summary?.average_risk_score);
  const selectedGroup =
    groupedOverview.find((group) => group.id === selectedGroupId) || groupedOverview[0];

  const displayedTotal =
    typeof summary?.total_reports === 'number' && Number.isFinite(summary.total_reports)
      ? summary.total_reports
      : null;
  const hasSavedReports = (displayedTotal !== null && displayedTotal > 0) || reports.length > 0;
  const breakdownTotal = overallRiskCounts
    ? overallRiskCounts.critical +
      overallRiskCounts.high +
      overallRiskCounts.medium +
      overallRiskCounts.low +
      overallRiskCounts.unclassified
    : null;

  return (
    <div className="space-y-7">
      <PageHeaderBanner
        icon={ScanSearch}
        title="Security Analysis"
        description="Evaluate suspicious messages or upload screenshots for OCR and scam analysis using the live CyberShield AI backend."
        badges={[{ label: 'Live API Connected', tone: 'green' }]}
        actions={<BackendStatusBadge showRetry />}
      />

      {/* Live Analyzer Workbench */}
      <section aria-label="Live scam analyzer workbench" className="space-y-4">
        <div
          role="tablist"
          aria-label="Choose analyzer mode"
          className="flex gap-6 border-b border-[#E5E9F0]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={analyzerTab === 'message'}
            onClick={() => handleTabChange('message')}
            className={`-mb-px inline-flex items-center gap-2 border-b-2 pb-3 text-[13.5px] font-medium transition-colors focus:outline-none focus-visible:text-[#2E5E96] ${
              analyzerTab === 'message'
                ? 'border-[#2E5E96] text-[#2E5E96]'
                : 'border-transparent text-[#64748B] hover:text-[#1E2430]'
            }`}
          >
            <MessageSquareWarning className="h-4 w-4" aria-hidden="true" />
            <span>Message Analyzer</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={analyzerTab === 'screenshot'}
            onClick={() => handleTabChange('screenshot')}
            className={`-mb-px inline-flex items-center gap-2 border-b-2 pb-3 text-[13.5px] font-medium transition-colors focus:outline-none focus-visible:text-[#2E5E96] ${
              analyzerTab === 'screenshot'
                ? 'border-[#2E5E96] text-[#2E5E96]'
                : 'border-transparent text-[#64748B] hover:text-[#1E2430]'
            }`}
          >
            <ImageUp className="h-4 w-4" aria-hidden="true" />
            <span>Screenshot Scanner</span>
          </button>
        </div>

        {analyzerTab === 'message' ? (
          <MessageAnalyzerPanel
            initialMessage={prefilledMessage}
            onAnalysisComplete={loadAnalysisOverview}
          />
        ) : (
          <ScreenshotAnalyzerPanel
            onSwitchToMessageAnalyzer={handleSwitchToMessageAnalyzer}
            onAnalysisComplete={loadAnalysisOverview}
          />
        )}
      </section>

      {/* Live Analysis Overview Section */}
      <section
        aria-labelledby="analysis-overview-heading"
        className="space-y-4 border-t border-[#E5E9F0] pt-7"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3
              id="analysis-overview-heading"
              className="text-[15px] font-semibold tracking-[-0.01em] text-[#1E2430]"
            >
              Analysis Overview
            </h3>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Live summary of your saved message, screenshot, and URL analyses from the backend.
            </p>
          </div>

          <button
            type="button"
            onClick={loadAnalysisOverview}
            disabled={reportsLoading}
            className="cs-btn-secondary h-8.5 self-start px-3 text-xs sm:self-auto"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${reportsLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>

        {reportsLoading ? (
          <div
            className="grid grid-cols-1 gap-5 xl:grid-cols-3"
            aria-busy="true"
            aria-label="Loading analysis overview"
          >
            <div className="cs-card space-y-4 p-5 xl:col-span-2">
              <div className="h-4 w-40 animate-pulse rounded bg-[#E5E9F0]" />
              <div className="h-24 w-full animate-pulse rounded-lg bg-[#EDF0F5]" />
              <div className="h-20 w-full animate-pulse rounded-lg bg-[#EDF0F5]" />
            </div>
            <div className="space-y-5 xl:col-span-1">
              <div className="cs-card space-y-3 p-5">
                <div className="h-4 w-32 animate-pulse rounded bg-[#E5E9F0]" />
                <div className="h-9 w-24 animate-pulse rounded bg-[#EDF0F5]" />
                <div className="h-2 w-full animate-pulse rounded bg-[#EDF0F5]" />
              </div>
              <div className="cs-card space-y-3 p-5">
                <div className="h-4 w-36 animate-pulse rounded bg-[#E5E9F0]" />
                <div className="h-16 w-full animate-pulse rounded bg-[#EDF0F5]" />
              </div>
            </div>
          </div>
        ) : reportsError ? (
          <StatePanel
            variant="error"
            title="Unable to load analysis overview"
            description={reportsError}
            actionLabel="Retry"
            onAction={loadAnalysisOverview}
          />
        ) : !hasSavedReports ? (
          <StatePanel
            variant="empty"
            title="No analysis data available yet."
            description="Run a message, screenshot, or URL analysis above to populate your live Analysis Overview with saved backend results."
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            {/* Grouped overview tabs & details */}
            <div className="cs-card overflow-hidden xl:col-span-2">
              <div className="grid grid-cols-1 md:grid-cols-5">
                <div
                  role="tablist"
                  aria-label="Analysis categories"
                  className="divide-y divide-[#EDF0F5] border-b border-[#E5E9F0] bg-[#F8F9FB] md:col-span-2 md:border-b-0 md:border-r"
                >
                  {groupedOverview.map((group) => {
                    const isSelected = group.id === selectedGroup.id;
                    const GroupIcon = group.icon;
                    return (
                      <button
                        key={group.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => setSelectedGroupId(group.id)}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2E5E96]/30 ${
                          isSelected
                            ? 'border-l-[2.5px] border-l-[#2E5E96] bg-[#EDF4FB]'
                            : 'hover:bg-[#F3F5F8]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${group.iconWrap}`}
                          >
                            <GroupIcon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p
                              className={`truncate text-[13px] font-semibold ${
                                isSelected ? 'text-[#2E5E96]' : 'text-[#1E2430]'
                              }`}
                            >
                              {group.label}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
                              {group.count} {group.count === 1 ? 'report' : 'reports'}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-semibold text-[#1E2430] tabular-nums">
                          {group.avgRiskScore !== null ? `${group.avgRiskScore}` : '—'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div
                  role="tabpanel"
                  aria-label={`${selectedGroup.label} summary`}
                  className="space-y-4 p-5 md:col-span-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-[14.5px] font-semibold text-[#1E2430]">
                        {selectedGroup.label}
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                        {selectedGroup.description}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center rounded-md border border-[#E5E9F0] bg-[#F3F5F8] px-2 py-0.5 font-mono text-[11px] font-medium text-[#334155] tabular-nums">
                      {selectedGroup.count} {selectedGroup.count === 1 ? 'report' : 'reports'}
                    </span>
                  </div>

                  {selectedGroup.count === 0 ? (
                    <div className="rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] px-4 py-6 text-center">
                      <p className="text-xs font-medium text-[#1E2430]">
                        No {selectedGroup.label.toLowerCase()} reports yet.
                      </p>
                      <p className="mt-1 text-[11.5px] text-[#64748B]">
                        Run a {selectedGroup.label.toLowerCase()} scan to populate this category.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <div className="rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3">
                          <p className="text-[10.5px] font-semibold tracking-wide text-[#64748B] uppercase">
                            Avg Risk Score
                          </p>
                          <p className="mt-1 text-lg font-semibold leading-none text-[#1E2430] tabular-nums">
                            {selectedGroup.avgRiskScore !== null
                              ? `${selectedGroup.avgRiskScore} / 100`
                              : 'Unavailable'}
                          </p>
                        </div>
                        <div className="rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3">
                          <p className="text-[10.5px] font-semibold tracking-wide text-[#64748B] uppercase">
                            High / Critical
                          </p>
                          <p className="mt-1 text-lg font-semibold leading-none text-[#872B2B] tabular-nums">
                            {selectedGroup.riskCounts
                              ? selectedGroup.riskCounts.high + selectedGroup.riskCounts.critical
                              : '—'}
                          </p>
                        </div>
                        <div className="col-span-2 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3 sm:col-span-1">
                          <p className="text-[10.5px] font-semibold tracking-wide text-[#64748B] uppercase">
                            Low / Medium
                          </p>
                          <p className="mt-1 text-lg font-semibold leading-none text-[#246348] tabular-nums">
                            {selectedGroup.riskCounts
                              ? selectedGroup.riskCounts.low + selectedGroup.riskCounts.medium
                              : '—'}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <p className="text-[11px] font-semibold tracking-wide text-[#64748B] uppercase">
                            Recent {selectedGroup.label}
                          </p>
                          <Link
                            to="/reports"
                            className="text-[11.5px] font-medium text-[#2E5E96] hover:text-[#244D7D]"
                          >
                            View all reports
                          </Link>
                        </div>

                        {recentReportsError ? (
                          <div className="rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] px-4 py-4 text-center">
                            <p className="text-xs text-[#64748B]">
                              Recent reports are currently unavailable.
                            </p>
                          </div>
                        ) : selectedGroup.recent.length === 0 ? (
                          <div className="rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] px-4 py-4 text-center">
                            <p className="text-xs text-[#64748B]">
                              {selectedGroup.count === 0
                                ? 'No saved reports in this category yet.'
                                : `No recent ${selectedGroup.label.toLowerCase()} reports found in the latest 50 records.`}
                            </p>
                          </div>
                        ) : (
                          <div className="divide-y divide-[#EDF0F5] overflow-hidden rounded-lg border border-[#E5E9F0]">
                            {selectedGroup.recent.map((report) => {
                              const risk = getRiskMeta(report.risk_level);
                              const RiskIcon = risk.icon;
                              return (
                                <div
                                  key={report.id}
                                  className="flex flex-col gap-1.5 bg-white px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                                >
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <p className="truncate font-medium text-[#1E2430]">
                                      {report.target_summary || 'Saved analysis report'}
                                    </p>
                                    <p className="flex items-center gap-1 text-[11px] text-[#64748B]">
                                      <CalendarClock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                      <span>{formatDate(report.created_at)}</span>
                                    </p>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-2">
                                    {typeof report.risk_score === 'number' &&
                                      !Number.isNaN(report.risk_score) && (
                                        <span className="font-mono text-[11px] text-[#475569] tabular-nums">
                                          {report.risk_score}/100
                                        </span>
                                      )}
                                    <span
                                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${risk.badge}`}
                                    >
                                      <RiskIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                                      {risk.label}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Overall summary cards */}
            <div className="flex flex-col gap-5 xl:col-span-1">
              <SectionCard>
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-[13.5px] font-semibold text-[#1E2430]">
                    Average Risk Score
                  </h4>
                  <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                    {displayedTotal !== null ? `${displayedTotal} saved` : 'Unavailable'}
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-[32px] font-semibold leading-none tracking-[-0.02em] text-[#1E2430] tabular-nums">
                    {overallAvgRiskScore !== null ? overallAvgRiskScore : '—'}
                  </span>
                  {overallAvgRiskScore !== null && (
                    <span className="text-xs text-[#64748B]">/ 100</span>
                  )}
                </div>
                {overallAvgRiskScore !== null && (
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#EDF0F5]">
                    <div
                      className="h-full rounded-full bg-[#2E5E96]"
                      style={{
                        width: `${Math.min(100, Math.max(0, overallAvgRiskScore))}%`,
                      }}
                    />
                  </div>
                )}
                <p className="mt-2.5 text-[11.5px] leading-relaxed text-[#64748B]">
                  {overallAvgRiskScore !== null
                    ? 'Higher score indicates higher scam risk (0 Low – 100 Critical) across all saved reports.'
                    : hasOverallSummary
                      ? 'No scored reports available yet.'
                      : 'Summary statistics are currently unavailable.'}
                </p>
              </SectionCard>

              <SectionCard className="flex-1">
                <div>
                  <h4 className="text-[13.5px] font-semibold text-[#1E2430]">
                    Risk Level Breakdown
                  </h4>
                  <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                    {displayedTotal !== null
                      ? `Across ${displayedTotal} saved ${displayedTotal === 1 ? 'report' : 'reports'}`
                      : 'Summary unavailable'}
                  </p>
                </div>

                {!overallRiskCounts ? (
                  <div className="mt-4 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] px-4 py-6 text-center">
                    <p className="text-xs font-medium text-[#1E2430]">—</p>
                    <p className="mt-1 text-[11.5px] text-[#64748B]">
                      Risk level breakdown is currently unavailable.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full bg-[#F1F4F8]">
                      {RISK_LEVELS.map((level) => {
                        const count = overallRiskCounts[level.key];
                        const pct = breakdownTotal > 0 ? (count / breakdownTotal) * 100 : 0;
                        if (pct <= 0) return null;
                        return (
                          <div
                            key={level.key}
                            className={`${level.bar} h-full border-r border-white last:border-r-0`}
                            style={{ width: `${pct}%` }}
                          />
                        );
                      })}
                      {overallRiskCounts.unclassified > 0 && breakdownTotal > 0 && (
                        <div
                          className="h-full border-r border-white bg-[#94A3B8] last:border-r-0"
                          style={{
                            width: `${(overallRiskCounts.unclassified / breakdownTotal) * 100}%`,
                          }}
                        />
                      )}
                    </div>

                    <div className="mt-4 divide-y divide-[#EDF0F5] border-t border-[#EDF0F5]">
                      {RISK_LEVELS.map((level) => {
                        const count = overallRiskCounts[level.key];
                        const pct =
                          breakdownTotal > 0 ? Math.round((count / breakdownTotal) * 100) : 0;
                        return (
                          <div
                            key={level.key}
                            className="flex items-center justify-between gap-3 py-2 text-[12.5px]"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2.5 w-2.5 shrink-0 rounded-sm ${level.dot}`}
                                aria-hidden="true"
                              />
                              <span className="font-medium text-[#334155]">{level.label}</span>
                            </div>
                            <div className="flex items-center gap-3 tabular-nums">
                              <span className="font-semibold text-[#1E2430]">{count}</span>
                              <span className="w-8 text-right text-xs text-[#64748B]">{pct}%</span>
                            </div>
                          </div>
                        );
                      })}
                      {overallRiskCounts.unclassified > 0 && (
                        <div className="flex items-center justify-between gap-3 py-2 text-[12.5px]">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-sm bg-[#94A3B8]"
                              aria-hidden="true"
                            />
                            <span className="font-medium text-[#334155]">Unclassified</span>
                          </div>
                          <div className="flex items-center gap-3 tabular-nums">
                            <span className="font-semibold text-[#1E2430]">
                              {overallRiskCounts.unclassified}
                            </span>
                            <span className="w-8 text-right text-xs text-[#64748B]">
                              {breakdownTotal > 0
                                ? Math.round((overallRiskCounts.unclassified / breakdownTotal) * 100)
                                : 0}
                              %
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </SectionCard>
            </div>
          </div>
        )}

        <div className="cs-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF0F5] bg-[#F8F9FB] px-5 py-3">
            <span className="text-xs font-semibold text-[#1E2430]">
              How Analysis Works
            </span>
          </div>
          <div className="grid grid-cols-1 divide-y divide-[#EDF0F5] md:grid-cols-3 md:divide-x md:divide-y-0">
            {ANALYSIS_EXPLAINERS.map((item) => {
              const Icon = EXPLAINER_ICONS[item.iconName] || Layers;
              return (
                <div key={item.id} className="space-y-2 p-5">
                  <div className="flex items-center gap-2 text-[#2E5E96]">
                    <span className="rounded bg-[#EDF4FB] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#2E5E96]">
                      {item.step}
                    </span>
                    <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    <h4 className="text-[13.5px] font-semibold text-[#1E2430]">
                      {item.title}
                    </h4>
                  </div>
                  <p className="text-xs leading-relaxed text-[#64748B]">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
