import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Copy,
  Cpu,
  Eye,
  FileBarChart2,
  FileSearch,
  Gauge,
  Globe,
  Hash,
  Image as ImageIcon,
  Info,
  Layers,
  Link2,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Search,
  SearchX,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';

import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import {
  getReports,
  getReportDetail,
  getReportSummary,
  deleteReport,
  deleteAllReports,
} from '../services/cybershieldApi.js';

const TYPE_OPTIONS = [
  {
    label: 'All Reports',
    value: 'All',
    icon: Layers,
    description: 'Across all saved analyses',
  },
  {
    label: 'Messages',
    value: 'message',
    icon: MessageSquareText,
    description: 'Filtered to message analyses',
  },
  {
    label: 'Screenshots',
    value: 'screenshot',
    icon: ImageIcon,
    description: 'Filtered to screenshot analyses',
  },
  {
    label: 'URLs',
    value: 'url',
    icon: Link2,
    description: 'Filtered to URL analyses',
  },
];

const RISK_LEVEL_OPTIONS = [
  { label: 'All Risk Levels', value: 'All' },
  { label: 'Low', value: 'low' },
  { label: 'Medium', value: 'medium' },
  { label: 'High', value: 'high' },
  { label: 'Critical', value: 'critical' },
];

const ANALYSIS_META = {
  message: {
    label: 'Message Analysis',
    icon: MessageSquareText,
    iconWrap: 'border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]',
    tag: 'border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]',
  },
  screenshot: {
    label: 'Screenshot Analysis',
    icon: ImageIcon,
    iconWrap: 'border-[#E4DFF2] bg-[#F4F2FA] text-[#564D7C]',
    tag: 'border-[#E4DFF2] bg-[#F4F2FA] text-[#564D7C]',
  },
  url: {
    label: 'URL Analysis',
    icon: Link2,
    iconWrap: 'border-[#E5E9F0] bg-[#F3F5F8] text-[#334155]',
    tag: 'border-[#E5E9F0] bg-[#F3F5F8] text-[#334155]',
  },
  default: {
    label: 'Security Analysis',
    icon: FileBarChart2,
    iconWrap: 'border-[#E5E9F0] bg-[#F3F5F8] text-[#334155]',
    tag: 'border-[#E5E9F0] bg-[#F3F5F8] text-[#475569]',
  },
};

function getAnalysisMeta(type) {
  const key = String(type || '').toLowerCase();
  return (
    ANALYSIS_META[key] || {
      ...ANALYSIS_META.default,
      label: type || 'Unknown Analysis',
    }
  );
}

function getRiskStyle(risk) {
  const value = String(risk || '').toLowerCase();

  if (value.includes('critical')) {
    return {
      label: risk || 'Critical',
      badge: 'border-[#E6C2C2] bg-[#FAEDED] text-[#872B2B]',
      dot: 'bg-[#B84A4A]',
      icon: ShieldAlert,
    };
  }

  if (value.includes('high')) {
    return {
      label: risk || 'High',
      badge: 'border-[#EED0D0] bg-[#FDF2F2] text-[#9B3B3B]',
      dot: 'bg-[#C46060]',
      icon: AlertTriangle,
    };
  }

  if (value.includes('medium')) {
    return {
      label: risk || 'Medium',
      badge: 'border-[#EBD9AE] bg-[#FDF8EC] text-[#826016]',
      dot: 'bg-[#C29638]',
      icon: AlertCircle,
    };
  }

  if (value.includes('low')) {
    return {
      label: risk || 'Low',
      badge: 'border-[#CBE3D7] bg-[#F0F7F4] text-[#246348]',
      dot: 'bg-[#3F8F6B]',
      icon: ShieldCheck,
    };
  }

  return {
    label: risk || 'Unknown risk',
    badge: 'border-[#E5E9F0] bg-[#F3F5F8] text-[#475569]',
    dot: 'bg-[#94A3B8]',
    icon: Info,
  };
}

function getUrlActionStyle(action) {
  const normalized = String(action || '').trim().toLowerCase();

  if (normalized === 'allow') {
    return {
      label: 'Allow',
      badge: 'border-[#CBE3D7] bg-[#F0F7F4] text-[#246348]',
      icon: ShieldCheck,
    };
  }

  if (normalized === 'warn') {
    return {
      label: 'Warn',
      badge: 'border-[#EBD9AE] bg-[#FDF8EC] text-[#826016]',
      icon: AlertTriangle,
    };
  }

  if (normalized === 'block') {
    return {
      label: 'Block',
      badge: 'border-[#E6C2C2] bg-[#FAEDED] text-[#872B2B]',
      icon: ShieldBan,
    };
  }

  return {
    label: String(action || 'Unknown').trim() || 'Unknown',
    badge: 'border-[#E5E9F0] bg-[#F3F5F8] text-[#475569]',
    icon: Info,
  };
}

function formatDate(value) {
  if (!value) return 'Date unavailable';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Date unavailable';
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function formatProvider(provider) {
  if (!provider) return 'Unavailable';
  return String(provider)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function ReportsSkeleton() {
  return (
    <div
      className="grid grid-cols-1 gap-4 md:grid-cols-2"
      aria-busy="true"
      aria-label="Loading saved reports"
    >
      {[0, 1, 2, 3].map((idx) => (
        <div key={idx} className="cs-card space-y-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 animate-pulse rounded-lg bg-[#EDF0F5]" />
              <div className="space-y-2">
                <div className="h-3.5 w-36 animate-pulse rounded bg-[#E5E9F0]" />
                <div className="h-2.5 w-24 animate-pulse rounded bg-[#EDF0F5]" />
              </div>
            </div>
            <div className="h-5 w-18 animate-pulse rounded-md bg-[#EDF0F5]" />
          </div>

          <div className="space-y-2 rounded-lg border border-[#EDF0F5] bg-[#F8F9FB] p-3">
            <div className="h-3 w-full animate-pulse rounded bg-[#E5E9F0]" />
            <div className="h-3 w-4/5 animate-pulse rounded bg-[#EDF0F5]" />
          </div>

          <div className="flex items-center justify-between border-t border-[#EDF0F5] pt-3.5">
            <div className="h-3 w-28 animate-pulse rounded bg-[#EDF0F5]" />
            <div className="flex gap-2">
              <div className="h-8 w-24 animate-pulse rounded-lg bg-[#EDF4FB]" />
              <div className="h-8 w-16 animate-pulse rounded-lg bg-[#EDF0F5]" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function EmptyState({
  hasSearch,
  hasTypeFilter,
  hasRiskFilter,
  onClearSearch,
  onResetFilters,
}) {
  const Icon = hasSearch ? SearchX : FileBarChart2;
  const hasAnyFilter = hasTypeFilter || hasRiskFilter;

  return (
    <div className="cs-card flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]">
        <Icon className="h-6 w-6" strokeWidth={1.7} aria-hidden="true" />
      </div>

      <h3 className="mt-4 text-[16px] font-semibold text-[#1E2430]">
        {hasSearch
          ? 'No matching reports found'
          : hasAnyFilter
          ? 'No saved reports match the selected filters'
          : 'No saved reports found'}
      </h3>

      <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-[#64748B]">
        {hasSearch
          ? 'Try adjusting your search keywords or clear the filter to browse all loaded reports on this page.'
          : hasAnyFilter
          ? 'Reset the analysis type or risk-level filter, or run a new analysis to see matching saved reports here.'
          : 'Reports from completed message, screenshot, and URL analyses will appear here.'}
      </p>

      {(hasSearch || hasAnyFilter) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {hasSearch && (
            <button
              type="button"
              onClick={onClearSearch}
              className="cs-btn-primary h-9 px-4 text-xs"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Clear search
            </button>
          )}
          {hasAnyFilter && (
            <button
              type="button"
              onClick={onResetFilters}
              className="cs-btn-secondary h-9 px-4 text-xs"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Reset filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ReportCard({ report, onView, onRequestDelete, deletingId }) {
  const meta = getAnalysisMeta(report.analysis_type);
  const risk = getRiskStyle(report.risk_level);
  const TypeIcon = meta.icon;
  const RiskIcon = risk.icon;
  const isDeleting = deletingId === report.id;

  return (
    <article className="cs-card flex h-full flex-col gap-4 p-5 transition-all duration-150 hover:border-[#C5D4E5] hover:shadow-[0_6px_18px_rgba(15,23,42,0.06)]">
      {/* Header row */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${meta.iconWrap}`}
          >
            <TypeIcon className="h-4.5 w-4.5" strokeWidth={1.8} aria-hidden="true" />
          </div>

          <div className="min-w-0">
            <h3 className="truncate text-[14.5px] font-semibold tracking-[-0.01em] text-[#1E2430]">
              {meta.label}
            </h3>
            <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[#64748B]">
              <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{formatDate(report.created_at)}</span>
            </p>
          </div>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-[11.5px] font-medium capitalize ${risk.badge}`}
        >
          <RiskIcon className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
          {risk.label}
        </span>
      </div>

      {/* Target summary */}
      <div className="flex-1 rounded-lg border border-[#EDF0F5] bg-[#F8F9FB] px-3.5 py-2.5">
        <p className="mb-1 text-[10.5px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
          Target Summary
        </p>
        <p className="line-clamp-3 break-words text-[13px] leading-relaxed text-[#334155]">
          {report.target_summary || 'No target summary available'}
        </p>
      </div>

      {/* Optional metadata */}
      {(report.detected_language ||
        (report.risk_score !== null && report.risk_score !== undefined)) && (
        <div className="flex flex-wrap items-center gap-2">
          {report.detected_language && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11.5px] font-medium ${meta.tag}`}
            >
              <Globe className="h-3 w-3 shrink-0" aria-hidden="true" />
              {report.detected_language}
            </span>
          )}

          {report.risk_score !== null && report.risk_score !== undefined && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E9F0] bg-white px-2 py-0.5 text-[11.5px] font-medium text-[#475569]">
              <Gauge className="h-3 w-3 shrink-0 text-[#64748B]" aria-hidden="true" />
              Score: <strong className="font-semibold text-[#1E2430]">{report.risk_score}</strong>
            </span>
          )}
        </div>
      )}

      {/* Footer: report ID + actions */}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-[#EDF0F5] pt-3.5">
        <div
          className="flex min-w-0 max-w-[170px] items-center gap-1 text-[11px] text-[#64748B]"
          title={`Report ID: ${report.id}`}
        >
          <Hash className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="truncate font-mono">{report.id}</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onView(report.id)}
            title="View report details"
            className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-[#D2E2F2] bg-[#EDF4FB] px-3 text-[12.5px] font-medium text-[#2E5E96] transition-colors hover:bg-[#DCEAF7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            View Details
          </button>

          <button
            type="button"
            onClick={() => onRequestDelete(report)}
            disabled={isDeleting}
            title="Delete saved report"
            aria-label={`Delete report ${report.id}`}
            className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-[#E5E9F0] bg-white px-3 text-[12.5px] font-medium text-[#64748B] transition-colors hover:border-[#E6C2C2] hover:bg-[#FAEDED] hover:text-[#872B2B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B84A4A]/25 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isDeleting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isDeleting ? 'Deleting...' : 'Delete'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}

function ReportDetailPanel({
  report,
  loading,
  error,
  onClose,
  onRequestDelete,
  deletingId,
}) {
  const [copiedId, setCopiedId] = useState(false);
  const isOpen = Boolean(report || loading || error);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    setCopiedId(false);
  }, [report?.id]);

  if (!isOpen) return null;

  const meta = getAnalysisMeta(report?.analysis_type);
  const risk = getRiskStyle(report?.risk_level);
  const TypeIcon = meta.icon;
  const RiskIcon = risk.icon;

  const arraySections = [
    {
      title: 'Confirmed Threats',
      items: report?.confirmed_threats,
      icon: ShieldAlert,
      boxClass: 'border-[#E6C2C2] bg-[#FAEDED]/70',
      titleClass: 'text-[#872B2B]',
      dotClass: 'bg-[#B84A4A]',
    },
    {
      title: 'Suspicious Indicators',
      items: report?.suspicious_indicators,
      icon: AlertTriangle,
      boxClass: 'border-[#EED0D0] bg-[#FDF2F2]/70',
      titleClass: 'text-[#9B3B3B]',
      dotClass: 'bg-[#C46060]',
    },
    {
      title: 'Suspicious Characteristics',
      items: report?.suspicious_characteristics,
      icon: AlertCircle,
      boxClass: 'border-[#EBD9AE] bg-[#FDF8EC]/70',
      titleClass: 'text-[#826016]',
      dotClass: 'bg-[#C29638]',
    },
    {
      title: 'Informational Observations',
      items: report?.informational_observations,
      icon: Info,
      boxClass: 'border-[#D2E2F2] bg-[#EDF4FB]/70',
      titleClass: 'text-[#2E5E96]',
      dotClass: 'bg-[#2E5E96]',
    },
    {
      title: 'Recommended Actions',
      items: report?.recommended_actions,
      icon: CheckCircle2,
      boxClass: 'border-[#CBE3D7] bg-[#F0F7F4]/70',
      titleClass: 'text-[#246348]',
      dotClass: 'bg-[#3F8F6B]',
    },
  ];

  const handleCopyId = async () => {
    if (!report?.id || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(String(report.id));
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div
      className="cs-pastel-fade-in fixed inset-0 z-50 flex items-end justify-end bg-[#1E2430]/25 backdrop-blur-[1px] sm:items-stretch"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-detail-title"
        className="cs-pastel-slide-in flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl border border-[#E5E9F0] bg-white shadow-[-12px_0_36px_rgba(15,23,42,0.12)] sm:max-h-screen sm:max-w-[560px] sm:rounded-l-2xl sm:rounded-tr-none"
      >
        {/* Header */}
        <div className="border-b border-[#E5E9F0] bg-[#F8F9FB] px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${meta.iconWrap}`}
              >
                {loading ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                ) : (
                  <TypeIcon className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
                )}
              </div>

              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                  Report Details
                </p>
                <h2
                  id="report-detail-title"
                  className="truncate text-[18px] font-semibold tracking-[-0.015em] text-[#1E2430]"
                >
                  {loading
                    ? 'Loading report...'
                    : error
                    ? 'Unable to load report'
                    : meta.label}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close report details"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E9F0] bg-white text-[#64748B] transition-colors hover:bg-[#F3F5F8] hover:text-[#1E2430] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {report && !loading && (
            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-[11.5px] font-medium capitalize ${risk.badge}`}
              >
                <RiskIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {risk.label}
              </span>

              <button
                type="button"
                onClick={handleCopyId}
                title="Copy report ID"
                className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-[#E5E9F0] bg-white px-2.5 py-0.5 font-mono text-[11px] text-[#475569] transition-colors hover:bg-[#F3F5F8]"
              >
                {copiedId ? (
                  <Check className="h-3 w-3 shrink-0 text-[#246348]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3 shrink-0 text-[#94A3B8]" aria-hidden="true" />
                )}
                <span className="truncate">{report.id}</span>
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto bg-white px-6 py-5">
          {loading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {[0, 1, 2, 3, 4, 5].map((idx) => (
                  <div key={idx} className="space-y-2 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3.5">
                    <div className="h-2.5 w-20 animate-pulse rounded bg-[#E5E9F0]" />
                    <div className="h-4 w-28 animate-pulse rounded bg-[#DCE3EC]" />
                  </div>
                ))}
              </div>
              <div className="space-y-2 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-4">
                <div className="h-3 w-32 animate-pulse rounded bg-[#DCE3EC]" />
                <div className="h-3 w-full animate-pulse rounded bg-[#E5E9F0]" />
                <div className="h-3 w-5/6 animate-pulse rounded bg-[#E5E9F0]" />
              </div>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-[#E6C2C2] bg-[#FAEDED]/70 px-6 py-10 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#E6C2C2] bg-white text-[#872B2B]">
                <AlertCircle className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="mt-3 text-sm font-semibold text-[#7A2727]">
                Could not load report details
              </h3>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#8C4343]">
                {error}
              </p>
            </div>
          ) : report ? (
            <>
              {/* Metadata grid */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3.5">
                  <span className="text-[10.5px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                    Analysis Type
                  </span>
                  <strong className="mt-1 block text-[13.5px] font-semibold text-[#1E2430]">
                    {meta.label}
                  </strong>
                </div>

                <div className="rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3.5">
                  <span className="text-[10.5px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                    Risk Level
                  </span>
                  <strong className="mt-1 block text-[13.5px] font-semibold capitalize text-[#1E2430]">
                    {report.risk_level || 'Unknown'}
                  </strong>
                </div>

                <div className="rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3.5">
                  <span className="text-[10.5px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                    Risk Score
                  </span>
                  <strong className="mt-1 block text-[13.5px] font-semibold text-[#1E2430]">
                    {report.risk_score ?? 'Unavailable'}
                  </strong>
                </div>

                <div className="rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3.5">
                  <span className="text-[10.5px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                    Created At
                  </span>
                  <strong className="mt-1 block text-[13.5px] font-semibold text-[#1E2430]">
                    {formatDate(report.created_at)}
                  </strong>
                </div>

                <div className="rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3.5">
                  <span className="text-[10.5px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                    Detected Language
                  </span>
                  <strong className="mt-1 block text-[13.5px] font-semibold text-[#1E2430]">
                    {report.detected_language || 'Unavailable'}
                  </strong>
                </div>

                <div className="rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3.5">
                  <span className="text-[10.5px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                    Analysis Provider
                  </span>
                  <strong className="mt-1 block text-[13.5px] font-semibold text-[#1E2430]">
                    {formatProvider(report.analysis_provider)}
                  </strong>
                </div>
              </div>

              {report.target_summary && (
                <div className="rounded-lg border border-[#E5E9F0] bg-white p-4">
                  <h3 className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-[#1E2430]">
                    <FileSearch className="h-4 w-4 text-[#2E5E96]" aria-hidden="true" />
                    Target Summary
                  </h3>
                  <p className="break-words text-[13px] leading-relaxed text-[#475569]">
                    {report.target_summary}
                  </p>
                </div>
              )}

              {report.explanation && (
                <div className="rounded-lg border border-[#D2E2F2] bg-[#EDF4FB]/60 p-4">
                  <h3 className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-[#2E5E96]">
                    <Info className="h-4 w-4" aria-hidden="true" />
                    Analysis Explanation
                  </h3>
                  <p className="whitespace-pre-line break-words text-[13px] leading-relaxed text-[#334155]">
                    {report.explanation}
                  </p>
                </div>
              )}

              {report.url_action && (() => {
                const actionStyle = getUrlActionStyle(report.url_action);
                const ActionIcon = actionStyle.icon;

                return (
                  <div className="rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-4">
                    <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold text-[#1E2430]">
                      <Link2 className="h-4 w-4 text-[#2E5E96]" aria-hidden="true" />
                      URL Action
                    </h3>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-[11.5px] font-semibold ${actionStyle.badge}`}
                    >
                      <ActionIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="break-words">{actionStyle.label}</span>
                    </span>
                  </div>
                );
              })()}

              {arraySections.map((section) => {
                if (!Array.isArray(section.items) || section.items.length === 0) {
                  return null;
                }
                const SectionIcon = section.icon;

                return (
                  <div
                    key={section.title}
                    className={`rounded-lg border p-4 ${section.boxClass}`}
                  >
                    <h3
                      className={`mb-2.5 flex items-center gap-2 text-xs font-semibold ${section.titleClass}`}
                    >
                      <SectionIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {section.title}
                    </h3>
                    <ul className="space-y-2">
                      {section.items.map((item, index) => (
                        <li
                          key={`${section.title}-${index}`}
                          className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[#334155]"
                        >
                          <span
                            className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${section.dotClass}`}
                            aria-hidden="true"
                          />
                          <span className="break-words">
                            {typeof item === 'string' ? item : JSON.stringify(item)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}

              {report.disclaimer && (
                <div className="rounded-lg border border-[#E5E9F0] bg-[#F3F5F8] p-3.5">
                  <p className="text-[10.5px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                    Disclaimer
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                    {report.disclaimer}
                  </p>
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E9F0] bg-[#F8F9FB] px-6 py-3.5">
          {report && !loading ? (
            <button
              type="button"
              onClick={() => onRequestDelete(report)}
              disabled={deletingId === report.id}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E6C2C2] bg-white px-3.5 text-xs font-medium text-[#872B2B] transition-colors hover:bg-[#FAEDED] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {deletingId === report.id ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {deletingId === report.id ? 'Deleting...' : 'Delete Report'}
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onClose}
            className="cs-btn-primary h-9 px-5 text-xs"
          >
            Close
          </button>
        </div>
      </section>
    </div>
  );
}

function DeleteConfirmModal({ report, isDeleting, onCancel, onConfirm }) {
  useEffect(() => {
    if (!report) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isDeleting) {
        onCancel();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [report, isDeleting, onCancel]);

  if (!report) return null;

  const meta = getAnalysisMeta(report.analysis_type);

  return (
    <div
      className="cs-pastel-fade-in fixed inset-0 z-[60] flex items-center justify-center bg-[#1E2430]/30 p-4 backdrop-blur-[1px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isDeleting) {
          onCancel();
        }
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-report-title"
        aria-describedby="delete-report-desc"
        className="cs-pastel-pop-in w-full max-w-md rounded-xl border border-[#E5E9F0] bg-white p-6 shadow-[0_18px_42px_rgba(15,23,42,0.16)]"
      >
        <div className="mx-auto mb-3.5 flex h-11 w-11 items-center justify-center rounded-lg border border-[#E6C2C2] bg-[#FAEDED] text-[#872B2B]">
          <Trash2 className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
        </div>

        <h2
          id="delete-report-title"
          className="text-center text-[17px] font-semibold text-[#1E2430]"
        >
          Delete saved report?
        </h2>

        <p
          id="delete-report-desc"
          className="mt-1.5 text-center text-[13px] leading-relaxed text-[#64748B]"
        >
          Are you sure you want to permanently remove this{' '}
          <strong className="font-medium text-[#1E2430]">
            {meta.label.toLowerCase()}
          </strong>
          ? This cannot be undone.
        </p>

        {(report.target_summary || report.id) && (
          <div className="mt-4 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] px-3.5 py-2.5 text-left">
            {report.target_summary && (
              <p className="line-clamp-2 break-words text-xs text-[#334155]">
                {report.target_summary}
              </p>
            )}
            <p className="mt-1 truncate font-mono text-[10.5px] text-[#64748B]">
              ID: {report.id}
            </p>
          </div>
        )}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={isDeleting}
            className="cs-btn-secondary h-9 flex-1 px-4 text-xs sm:flex-none"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={isDeleting}
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#B84A4A] bg-[#B84A4A] px-4 text-xs font-medium text-white transition-colors hover:bg-[#9E3D3D] disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none"
          >
            {isDeleting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            {isDeleting ? 'Deleting...' : 'Delete Report'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ReportsPage() {
  const [reports, setReports] = useState([]);
  const [summary, setSummary] = useState(null);

  const outletContext = useOutletContext();
  const [localSearch, setLocalSearch] = useState('');
  const search = outletContext?.searchQuery ?? localSearch;
  const setSearch = outletContext?.setSearchQuery ?? setLocalSearch;

  const [analysisType, setAnalysisType] = useState('All');
  const [riskLevel, setRiskLevel] = useState('All');

  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(null);
  const [totalPages, setTotalPages] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [selectedReport, setSelectedReport] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [reportPendingDelete, setReportPendingDelete] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [deleteAllPending, setDeleteAllPending] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);

  const listAbortRef = useRef(null);
  const detailAbortRef = useRef(null);

  const pageSize = 20;

  const loadReports = useCallback(async () => {
    if (listAbortRef.current) {
      listAbortRef.current.abort();
    }
    const controller = new AbortController();
    listAbortRef.current = controller;

    setLoading(true);
    setError('');

    try {
      const response = await getReports({
        analysisType: analysisType === 'All' ? undefined : analysisType,
        riskLevel: riskLevel === 'All' ? undefined : riskLevel,
        page,
        pageSize,
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      const items = Array.isArray(response)
        ? response
        : response?.items ?? response?.reports ?? [];

      setReports(items);
      setTotal(response?.total ?? items.length);
      setTotalPages(response?.total_pages ?? 1);

      try {
        const summaryResponse = await getReportSummary({
          analysisType: analysisType === 'All' ? undefined : analysisType,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        setSummary(summaryResponse);
      } catch (summaryErr) {
        if (controller.signal.aborted || summaryErr?.code === 'aborted') return;
        setSummary(null);
      }
    } catch (err) {
      if (controller.signal.aborted || err?.code === 'aborted') return;
      setReports([]);
      setTotal(null);
      setTotalPages(1);
      setSummary(null);
      setError(
        err?.message || 'Unable to load saved reports. Please try again.'
      );
    } finally {
      if (listAbortRef.current === controller) {
        listAbortRef.current = null;
        setLoading(false);
      }
    }
  }, [analysisType, riskLevel, page]);

  useEffect(() => {
    loadReports();
    return () => {
      if (listAbortRef.current) {
        listAbortRef.current.abort();
      }
    };
  }, [loadReports]);

  useEffect(() => {
    return () => {
      if (detailAbortRef.current) {
        detailAbortRef.current.abort();
      }
    };
  }, []);

  const filteredReports = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return reports;

    return reports.filter((report) => {
      const searchableText = [
        report.id,
        report.analysis_type,
        report.target_summary,
        report.risk_level,
        report.detected_language,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return searchableText.includes(query);
    });
  }, [reports, search]);

  const activeFilterOption =
    TYPE_OPTIONS.find((opt) => opt.value === analysisType) || TYPE_OPTIONS[0];

  const totalSavedCount = error
    ? null
    : (summary?.total_reports ?? total);

  const handleTypeChange = (value) => {
    setAnalysisType(value);
    setPage(1);
  };

  const handleRiskLevelChange = (event) => {
    setRiskLevel(event.target.value);
    setPage(1);
  };

  const handleResetFilters = () => {
    setAnalysisType('All');
    setRiskLevel('All');
    setPage(1);
  };

  const handleViewReport = async (reportId) => {
    if (detailAbortRef.current) {
      detailAbortRef.current.abort();
    }
    const controller = new AbortController();
    detailAbortRef.current = controller;

    setDetailLoading(true);
    setDetailError('');
    setSelectedReport(null);

    try {
      const response = await getReportDetail(reportId, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setSelectedReport(response?.report ?? response);
    } catch (err) {
      if (controller.signal.aborted || err?.code === 'aborted') return;
      setDetailError(err?.message || 'Unable to load report details.');
    } finally {
      if (detailAbortRef.current === controller) {
        detailAbortRef.current = null;
        setDetailLoading(false);
      }
    }
  };

  const handleCloseDetail = () => {
    if (detailAbortRef.current) {
      detailAbortRef.current.abort();
      detailAbortRef.current = null;
    }
    setSelectedReport(null);
    setDetailError('');
    setDetailLoading(false);
  };

  const handleConfirmDelete = async () => {
    if (!reportPendingDelete) return;
    const reportId = reportPendingDelete.id;

    setDeletingId(reportId);
    setActionError('');

    try {
      await deleteReport(reportId);

      if (selectedReport?.id === reportId) {
        handleCloseDetail();
      }

      setReportPendingDelete(null);
      await loadReports();
    } catch (err) {
      setReportPendingDelete(null);
      setActionError(err?.message || 'Unable to delete this report.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleConfirmDeleteAll = async () => {
    setDeletingAll(true);
    setActionError('');

    if (listAbortRef.current) {
      listAbortRef.current.abort();
    }

    try {
      const response = await deleteAllReports();
      const deletedCount = Number(response?.deleted_count ?? 0);

      setReports([]);
      setTotal(0);
      setTotalPages(1);
      setPage(1);
      setSummary(null);
      setSelectedReport(null);
      setDeleteAllPending(false);

      setActionError('');
      setSuccessMessage(`Deleted ${deletedCount} saved report(s).`);
    } catch (err) {
      setDeleteAllPending(false);
      setActionError(err?.message || 'Unable to delete all reports.');
    } finally {
      setDeletingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeaderBanner
        icon={FileBarChart2}
        title="Security Reports"
        description="View, search, and manage reports saved from your completed message, screenshot, and URL analyses."
        badges={[{ label: 'Live Backend Storage', tone: 'blue' }]}
        actions={
          <button
            type="button"
            onClick={loadReports}
            disabled={loading}
            className="cs-btn-secondary h-9 px-3.5 text-[13px]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        }
      />

      {/* Summary Card + Toolbar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section
          aria-label="Reports summary"
          className="cs-card flex items-center justify-between gap-4 p-5 lg:col-span-4"
        >
          <div className="min-w-0">
            <span className="text-xs font-medium text-[#64748B]">
              Total Saved Reports
            </span>
            <div className="mt-1 flex items-baseline gap-2">
              {totalSavedCount === null && !loading ? (
                <strong className="text-[18px] font-semibold leading-tight text-[#872B2B]">
                  Unavailable
                </strong>
              ) : (
                <strong className="text-[30px] font-semibold leading-none tracking-[-0.02em] text-[#1E2430] tabular-nums">
                  {totalSavedCount === null ? '—' : totalSavedCount}
                </strong>
              )}
              {loading && (
                <span className="text-[11px] text-[#64748B]">Updating...</span>
              )}
            </div>
            <p className="mt-1 truncate text-[11.5px] text-[#64748B]">
              {error ? 'Could not load report totals' : activeFilterOption.description}
            </p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]">
            <FileBarChart2 className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
          </div>
        </section>

        <section
          aria-label="Filter and search reports"
          className="cs-card flex flex-col justify-center gap-3 p-4 lg:col-span-8"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="w-full space-y-1 sm:max-w-xs">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search loaded reports..."
                  aria-label="Search loaded reports on this page"
                  className="cs-input h-9 w-full pl-9 pr-8 text-[13px]"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#1E2430]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="reports-risk-filter"
                className="sr-only"
              >
                Filter by risk level
              </label>
              <select
                id="reports-risk-filter"
                value={riskLevel}
                onChange={handleRiskLevelChange}
                aria-label="Filter by risk level"
                className="cs-input h-9 bg-white px-3 text-[12.5px] font-medium text-[#334155]"
              >
                {RISK_LEVEL_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div
              className="inline-flex flex-wrap items-center rounded-lg border border-[#E5E9F0] bg-[#F3F5F8] p-0.5"
              role="tablist"
              aria-label="Filter by analysis type"
            >
              {TYPE_OPTIONS.map((option) => {
                const Icon = option.icon;
                const isActive = analysisType === option.value;

                return (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    key={option.value}
                    onClick={() => handleTypeChange(option.value)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[12px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30 ${
                      isActive
                        ? 'bg-white text-[#2E5E96] shadow-xs'
                        : 'text-[#64748B] hover:text-[#1E2430]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{option.label}</span>
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] text-[#64748B]">
              Search filters loaded reports on this page.
            </p>
          </div>
        </section>
      </div>

      {successMessage && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-[#B8DCC5] bg-[#EFF8F1] px-4 py-3 text-[13px] text-[#27613A]"
        >
          <div className="flex items-center justify-between gap-3">
            <span>{successMessage}</span>
            <button
              type="button"
              onClick={() => setSuccessMessage('')}
              aria-label="Dismiss success message"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-[#475569] sm:max-w-xl">
          <ShieldCheck
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64748B]"
            aria-hidden="true"
          />
          <span>
            Your saved reports contain redacted analysis information and are associated with this
            browser.{' '}
            <Link
              to="/privacy"
              className="whitespace-nowrap font-medium text-[#2E5E96] underline decoration-[#2E5E96]/40 underline-offset-2 transition-colors hover:text-[#244D7D] focus:outline-none focus-visible:rounded focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30"
            >
              How your data is handled
            </Link>
          </span>
        </div>

        <button
          type="button"
          onClick={() => setDeleteAllPending(true)}
          disabled={deletingAll || loading || totalSavedCount === 0}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-[#E6C2C2] bg-white px-4 text-[13px] font-semibold text-[#9B3030] transition-colors hover:bg-[#FAEDED] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Delete All My Reports
        </button>
      </div>

      {/* Action error */}
      {actionError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E6C2C2] bg-[#FAEDED] px-4 py-3 text-[13px] text-[#872B2B]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError('')}
            aria-label="Dismiss error"
            className="rounded-md p-1 hover:bg-white/70"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main list error state */}
      {error && (
        <div
          role="alert"
          className="flex flex-col items-center justify-center rounded-xl border border-[#E6C2C2] bg-[#FAEDED]/70 px-6 py-12 text-center"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#E6C2C2] bg-white text-[#872B2B]">
            <CloudOff className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <h3 className="mt-3.5 text-[15px] font-semibold text-[#7A2727]">
            Unable to load saved reports
          </h3>
          <p className="mt-1 max-w-md text-[13px] leading-relaxed text-[#8C4343]">
            {error}
          </p>
          <button
            type="button"
            onClick={loadReports}
            className="cs-btn-secondary mt-4 h-9 px-4 text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Try again
          </button>
        </div>
      )}

      {/* Loading skeleton / Cards / Empty state */}
      {loading ? (
        <ReportsSkeleton />
      ) : !error ? (
        <>
          {filteredReports.length === 0 ? (
            <EmptyState
              hasSearch={Boolean(search.trim())}
              hasTypeFilter={analysisType !== 'All'}
              hasRiskFilter={riskLevel !== 'All'}
              onClearSearch={() => setSearch('')}
              onResetFilters={handleResetFilters}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredReports.map((report) => (
                <ReportCard
                  key={report.id}
                  report={report}
                  onView={handleViewReport}
                  onRequestDelete={setReportPendingDelete}
                  deletingId={deletingId}
                />
              ))}
            </div>
          )}

          {/* Pagination & count */}
          <div className="flex flex-col items-center gap-3 pt-1">
            {totalPages > 1 && (
              <nav
                aria-label="Reports pagination"
                className="inline-flex items-center gap-1 rounded-lg border border-[#E5E9F0] bg-white p-1 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
              >
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => current - 1)}
                  className="inline-flex h-8 items-center gap-1 rounded-md px-3 text-[12.5px] font-medium text-[#334155] transition-colors hover:bg-[#F3F5F8] disabled:cursor-not-allowed disabled:text-[#94A3B8] disabled:hover:bg-transparent"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  Previous
                </button>

                <span className="px-3 text-[12.5px] text-[#64748B]">
                  Page <strong className="font-semibold text-[#1E2430]">{page}</strong> of{' '}
                  <strong className="font-semibold text-[#1E2430]">{totalPages}</strong>
                </span>

                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((current) => current + 1)}
                  className="inline-flex h-8 items-center gap-1 rounded-md px-3 text-[12.5px] font-medium text-[#334155] transition-colors hover:bg-[#F3F5F8] disabled:cursor-not-allowed disabled:text-[#94A3B8] disabled:hover:bg-transparent"
                >
                  Next
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </nav>
            )}

            <p className="text-center text-xs text-[#64748B]">
              Showing <span className="font-semibold text-[#1E2430]">{filteredReports.length}</span>{' '}
              {filteredReports.length === 1 ? 'report' : 'reports'} on this page
              {total > 0 ? (
                <>
                  {' '}
                  out of <span className="font-semibold text-[#1E2430]">{total}</span> saved{' '}
                  {total === 1 ? 'report' : 'reports'}
                </>
              ) : null}
            </p>
          </div>
        </>
      ) : null}

      <ReportDetailPanel
        report={selectedReport}
        loading={detailLoading}
        error={detailError}
        onClose={handleCloseDetail}
        onRequestDelete={setReportPendingDelete}
        deletingId={deletingId}
      />

      <DeleteConfirmModal
        report={reportPendingDelete}
        isDeleting={Boolean(
          reportPendingDelete && deletingId === reportPendingDelete.id
        )}
        onCancel={() => {
          if (!deletingId) setReportPendingDelete(null);
        }}
        onConfirm={handleConfirmDelete}
      />

      {deleteAllPending && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deletingAll) {
              setDeleteAllPending(false);
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-all-title"
            aria-describedby="delete-all-description"
            className="w-full max-w-md rounded-xl border border-[#E6E5DF] bg-white p-6 shadow-xl"
          >
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-6 w-6 text-[#B45309]" />
              <h2 id="delete-all-title" className="text-lg font-semibold text-[#202938]">
                Delete all saved reports?
              </h2>
            </div>

            <p id="delete-all-description" className="mt-4 text-sm leading-6 text-[#475569]">
              This permanently deletes all saved analysis reports for this browser.
              This action cannot be undone.
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => setDeleteAllPending(false)}
                className="cs-btn-secondary h-10 px-4 text-sm"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={deletingAll}
                onClick={handleConfirmDeleteAll}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#A83232] px-4 text-sm font-semibold text-white hover:bg-[#8F2929] disabled:opacity-60"
              >
                {deletingAll ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" />
                    Delete All
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
