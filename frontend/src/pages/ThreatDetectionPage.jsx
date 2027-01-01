import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Info,
  Link2,
  Loader2,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import StatePanel from '../components/StatePanel.jsx';
import {
  getReportDetail,
  getReports,
  getReportSummary,
} from '../services/cybershieldApi.js';

const SEVERITY_OPTIONS = [
  { label: 'All', value: 'All' },
  { label: 'Critical', value: 'critical' },
  { label: 'High', value: 'high' },
  { label: 'Medium', value: 'medium' },
  { label: 'Low', value: 'low' },
];

const TYPE_OPTIONS = [
  { label: 'All Types', value: 'All' },
  { label: 'Message', value: 'message' },
  { label: 'Screenshot', value: 'screenshot' },
  { label: 'URL', value: 'url' },
];

const SEVERITY_META = {
  critical: {
    label: 'Critical',
    className: 'border-[#E6C2C2] bg-[#FAEDED] text-[#872B2B]',
    barClass: 'bg-[#B84A4A]',
  },
  high: {
    label: 'High',
    className: 'border-[#EED0D0] bg-[#FDF2F2] text-[#9B3B3B]',
    barClass: 'bg-[#C46060]',
  },
  medium: {
    label: 'Medium',
    className: 'border-[#EBD9AE] bg-[#FDF8EC] text-[#826016]',
    barClass: 'bg-[#C29638]',
  },
  low: {
    label: 'Low',
    className: 'border-[#CBE3D7] bg-[#F0F7F4] text-[#246348]',
    barClass: 'bg-[#3F8F6B]',
  },
  unknown: {
    label: 'Unknown',
    className: 'border-[#E5E9F0] bg-[#F3F5F8] text-[#475569]',
    barClass: 'bg-[#94A3B8]',
  },
};

const ANALYSIS_TYPE_META = {
  message: { label: 'Message', icon: MessageSquareText },
  screenshot: { label: 'Screenshot', icon: ImageIcon },
  url: { label: 'URL', icon: Link2 },
};

function getSeverityMeta(riskLevel) {
  const key = String(riskLevel || '').trim().toLowerCase();
  if (SEVERITY_META[key]) {
    return SEVERITY_META[key];
  }
  return {
    ...SEVERITY_META.unknown,
    label: riskLevel ? String(riskLevel) : 'Unknown',
  };
}

function getAnalysisTypeMeta(analysisType) {
  const key = String(analysisType || '').trim().toLowerCase();
  if (ANALYSIS_TYPE_META[key]) {
    return ANALYSIS_TYPE_META[key];
  }
  return {
    label: analysisType ? String(analysisType) : 'Unknown',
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

function formatProvider(provider) {
  if (!provider) return null;
  return String(provider)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function getRiskBarWidth(score) {
  const numeric = Number(score);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(100, numeric));
}

function DetectionDetails({
  item,
  detail,
  loading,
  error,
  onRetry,
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 py-2 text-xs text-[#64748B]">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2E5E96]" aria-hidden="true" />
        <span>Loading detection details...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E6C2C2] bg-[#FAEDED]/70 px-3.5 py-2.5 text-xs text-[#872B2B]">
        <span className="flex items-center gap-2">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </span>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-7 items-center gap-1 rounded-md border border-[#E6C2C2] bg-white px-2.5 text-[11.5px] font-medium text-[#872B2B] hover:bg-[#FDF2F2]"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const record = detail || item;
  const severity = getSeverityMeta(record.risk_level);
  const typeMeta = getAnalysisTypeMeta(record.analysis_type);
  const hasRiskScore =
    record.risk_score !== null &&
    record.risk_score !== undefined &&
    Number.isFinite(Number(record.risk_score));
  const providerLabel = formatProvider(record.analysis_provider);

  const listSections = [
    {
      title: 'Confirmed Threats',
      items: record.confirmed_threats,
      icon: ShieldAlert,
      color: 'text-[#872B2B]',
    },
    {
      title: 'Suspicious Indicators',
      items: record.suspicious_indicators,
      icon: AlertTriangle,
      color: 'text-[#9B3B3B]',
    },
    {
      title: 'Suspicious Characteristics',
      items: record.suspicious_characteristics,
      icon: AlertCircle,
      color: 'text-[#826016]',
    },
    {
      title: 'Informational Observations',
      items: record.informational_observations,
      icon: Info,
      color: 'text-[#2E5E96]',
    },
    {
      title: 'Recommended Actions',
      items: record.recommended_actions,
      icon: CheckCircle2,
      color: 'text-[#246348]',
    },
  ].filter((section) => Array.isArray(section.items) && section.items.length > 0);

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <div className="space-y-3 lg:col-span-2">
        <div>
          <span className="text-[11px] font-semibold tracking-wide text-[#64748B] uppercase">
            Target Summary
          </span>
          <p className="mt-1 break-words text-xs leading-relaxed text-[#334155]">
            {record.target_summary || 'No target summary available.'}
          </p>
        </div>

        {record.explanation && (
          <div>
            <span className="text-[11px] font-semibold tracking-wide text-[#64748B] uppercase">
              Analysis Explanation
            </span>
            <p className="mt-1 whitespace-pre-line break-words text-xs leading-relaxed text-[#475569]">
              {record.explanation}
            </p>
          </div>
        )}

        {listSections.map((section) => {
          const SectionIcon = section.icon;
          return (
            <div key={section.title}>
              <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-[#64748B] uppercase">
                {section.title}
              </p>
              <ul className="space-y-1.5">
                {section.items.map((entry, idx) => (
                  <li
                    key={`${section.title}-${idx}`}
                    className="flex items-start gap-2 text-xs text-[#1E2430]"
                  >
                    <SectionIcon
                      className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${section.color}`}
                      aria-hidden="true"
                    />
                    <span className="break-words">
                      {typeof entry === 'string' ? entry : JSON.stringify(entry)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}

        {record.disclaimer && (
          <p className="rounded-md border border-[#E5E9F0] bg-white px-3 py-2 text-[11.5px] leading-relaxed text-[#64748B]">
            {record.disclaimer}
          </p>
        )}
      </div>

      <div className="space-y-2.5 border-t border-[#E5E9F0] pt-3 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
        {hasRiskScore && (
          <>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#64748B]">Risk Score</span>
              <span className="font-semibold text-[#1E2430] tabular-nums">
                {record.risk_score}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E5E9F0]">
              <div
                className={`h-full rounded-full ${severity.barClass}`}
                style={{ width: `${getRiskBarWidth(record.risk_score)}%` }}
              />
            </div>
          </>
        )}

        <dl className="space-y-1.5 pt-2 text-[11.5px]">
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Report ID</dt>
            <dd className="break-all text-right font-mono text-[#1E2430]">
              {record.id}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Analysis Type</dt>
            <dd className="text-right text-[#1E2430]">{typeMeta.label}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Severity</dt>
            <dd className="text-right font-medium text-[#1E2430]">{severity.label}</dd>
          </div>
          {record.url_action && (
            <div className="flex justify-between gap-2">
              <dt className="text-[#64748B]">URL Action</dt>
              <dd className="text-right font-medium capitalize text-[#1E2430]">
                {record.url_action}
              </dd>
            </div>
          )}
          {record.detected_language && (
            <div className="flex justify-between gap-2">
              <dt className="text-[#64748B]">Language</dt>
              <dd className="text-right text-[#1E2430]">{record.detected_language}</dd>
            </div>
          )}
          {providerLabel && (
            <div className="flex justify-between gap-2">
              <dt className="text-[#64748B]">Provider</dt>
              <dd className="text-right text-[#1E2430]">{providerLabel}</dd>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Created</dt>
            <dd className="text-right text-[#1E2430]">{formatDate(record.created_at)}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

export default function ThreatDetectionPage() {
  const outletContext = useOutletContext() || {};
  const globalSearch = outletContext.searchQuery || '';
  const setGlobalSearch = outletContext.setSearchQuery;

  const [detections, setDetections] = useState([]);
  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const pageSize = 20;

  const [localSearch, setLocalSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');

  const [expandedId, setExpandedId] = useState(null);
  const [detailCache, setDetailCache] = useState({});
  const [detailLoadingId, setDetailLoadingId] = useState(null);
  const [detailErrors, setDetailErrors] = useState({});

  const listAbortRef = useRef(null);
  const detailAbortRef = useRef(null);
  const detailGenerationRef = useRef(0);
  const expandedIdRef = useRef(null);
  const fetchDetailRef = useRef(null);

  useEffect(() => {
    expandedIdRef.current = expandedId;
  }, [expandedId]);

  const effectiveSearch = (localSearch || globalSearch).trim().toLowerCase();

  const loadDetections = useCallback(async ({ clearCache = false } = {}) => {
    if (listAbortRef.current) {
      listAbortRef.current.abort();
    }
    const controller = new AbortController();
    listAbortRef.current = controller;

    setLoading(true);
    setError('');
    setSummaryError(false);
    if (clearCache) {
      detailGenerationRef.current += 1;
      if (detailAbortRef.current) {
        detailAbortRef.current.abort();
        detailAbortRef.current = null;
      }
      setDetailLoadingId(null);
      setDetailCache({});
      setDetailErrors({});
    }

    try {
      const response = await getReports({
        analysisType: typeFilter === 'All' ? undefined : typeFilter,
        riskLevel: severityFilter === 'All' ? undefined : severityFilter,
        page,
        pageSize,
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      const items = Array.isArray(response)
        ? response
        : response?.items ?? response?.reports ?? [];

      setDetections(items);
      setTotal(response?.total ?? items.length);
      setTotalPages(response?.total_pages ?? 1);

      if (clearCache && expandedIdRef.current) {
        const currentExpandedId = expandedIdRef.current;
        const stillVisible = items.some((entry) => entry.id === currentExpandedId);
        if (stillVisible) {
          fetchDetailRef.current?.(currentExpandedId, { force: true });
        } else {
          setExpandedId(null);
        }
      }

      try {
        const summaryResponse = await getReportSummary({
          analysisType: typeFilter === 'All' ? undefined : typeFilter,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setSummary(summaryResponse);
          setSummaryError(false);
        }
      } catch (summaryErr) {
        if (controller.signal.aborted || summaryErr?.code === 'aborted') return;
        setSummary(null);
        setSummaryError(true);
      }
    } catch (err) {
      if (controller.signal.aborted || err?.code === 'aborted') return;
      setDetections([]);
      setTotal(0);
      setTotalPages(1);
      setSummary(null);
      setSummaryError(false);
      setError(err?.message || 'Unable to load threat detections. Please try again.');
    } finally {
      if (listAbortRef.current === controller) {
        listAbortRef.current = null;
        setLoading(false);
      }
    }
  }, [typeFilter, severityFilter, page]);

  useEffect(() => {
    loadDetections();
    return () => {
      if (listAbortRef.current) {
        listAbortRef.current.abort();
      }
    };
  }, [loadDetections]);

  useEffect(() => {
    return () => {
      detailGenerationRef.current += 1;
      if (detailAbortRef.current) {
        detailAbortRef.current.abort();
        detailAbortRef.current = null;
      }
    };
  }, []);

  const fetchDetail = useCallback(async (id, { force = false } = {}) => {
    if (!id) return;
    if (!force && detailCache[id]) return;

    if (detailAbortRef.current) {
      detailAbortRef.current.abort();
    }
    const controller = new AbortController();
    const generation = detailGenerationRef.current;
    detailAbortRef.current = controller;

    setDetailLoadingId(id);
    setDetailErrors((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });

    try {
      const response = await getReportDetail(id, { signal: controller.signal });
      if (controller.signal.aborted || generation !== detailGenerationRef.current) {
        return;
      }
      const report = response?.report ?? response;
      setDetailCache((prev) => ({ ...prev, [id]: report }));
    } catch (err) {
      if (
        controller.signal.aborted ||
        generation !== detailGenerationRef.current ||
        err?.code === 'aborted'
      ) {
        return;
      }
      setDetailErrors((prev) => ({
        ...prev,
        [id]: err?.message || 'Unable to load detection details.',
      }));
    } finally {
      if (detailAbortRef.current === controller) {
        detailAbortRef.current = null;
        setDetailLoadingId((prev) => (prev === id ? null : prev));
      }
    }
  }, [detailCache]);

  useEffect(() => {
    fetchDetailRef.current = fetchDetail;
  }, [fetchDetail]);

  const summaryCounts = useMemo(() => {
    const totalCount =
      typeof summary?.total_reports === 'number' ? summary.total_reports : total;

    const byRisk =
      summary?.by_risk_level && typeof summary.by_risk_level === 'object'
        ? summary.by_risk_level
        : null;

    const criticalCount =
      byRisk && typeof byRisk.critical === 'number' ? byRisk.critical : null;
    const highCount =
      byRisk && typeof byRisk.high === 'number' ? byRisk.high : null;
    const criticalOrHigh =
      criticalCount !== null || highCount !== null
        ? (criticalCount ?? 0) + (highCount ?? 0)
        : null;

    const byType =
      summary?.by_type && typeof summary.by_type === 'object'
        ? summary.by_type
        : null;

    return {
      totalCount,
      criticalOrHigh,
      byType,
    };
  }, [summary, total]);

  const filteredDetections = useMemo(() => {
    if (!effectiveSearch) return detections;
    return detections.filter((item) => {
      const searchable = [
        item.id,
        item.analysis_type,
        item.target_summary,
        item.risk_level,
        item.detected_language,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return searchable.includes(effectiveSearch);
    });
  }, [detections, effectiveSearch]);

  const hasActiveFilters =
    severityFilter !== 'All' ||
    typeFilter !== 'All' ||
    Boolean(localSearch || globalSearch);

  function resetFilters() {
    setLocalSearch('');
    if (setGlobalSearch) setGlobalSearch('');
    setSeverityFilter('All');
    setTypeFilter('All');
    setPage(1);
  }

  function handleSeverityChange(value) {
    setSeverityFilter(value);
    setExpandedId(null);
    setPage(1);
  }

  function handleTypeChange(event) {
    setTypeFilter(event.target.value);
    setExpandedId(null);
    setPage(1);
  }

  function toggleRow(id) {
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    fetchDetail(id);
  }

  return (
    <div className="space-y-5">
      <PageHeaderBanner
        icon={ShieldAlert}
        title="Threat Detection"
        description="Review saved URL, message, and screenshot analyses returned by the CyberShield AI Reports API."
        badges={[{ label: 'Live Reports API', tone: 'blue' }]}
        actions={
          <button
            type="button"
            onClick={() => loadDetections({ clearCache: true })}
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

      {summaryError && !error ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#EBD9AE] bg-[#FDF8EC] px-4 py-3 text-[11.5px] font-medium text-[#6B4F10]"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#826016]" aria-hidden="true" />
            <span>Summary totals unavailable</span>
          </span>
          <button
            type="button"
            onClick={() => loadDetections()}
            disabled={loading}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-[#EBD9AE] bg-white px-2.5 text-[11.5px] font-medium text-[#6B4F10] hover:bg-[#FDF3DC] disabled:opacity-50"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-[#E5E9F0] bg-[#F3F5F8] px-4 py-3 text-[11.5px] font-medium tabular-nums text-[#334155]">
          <span>{summaryCounts.totalCount} total</span>
          {summaryCounts.criticalOrHigh !== null && (
            <span className="text-[#872B2B]">
              {summaryCounts.criticalOrHigh} critical/high
            </span>
          )}
          {summaryCounts.byType && typeof summaryCounts.byType.url === 'number' && (
            <span className="text-[#475569]">{summaryCounts.byType.url} URL</span>
          )}
          {summaryCounts.byType && typeof summaryCounts.byType.message === 'number' && (
            <span className="text-[#475569]">{summaryCounts.byType.message} message</span>
          )}
          {summaryCounts.byType && typeof summaryCounts.byType.screenshot === 'number' && (
            <span className="text-[#475569]">
              {summaryCounts.byType.screenshot} screenshot
            </span>
          )}
          {severityFilter !== 'All' && (
            <span className="text-[11px] font-normal text-[#64748B]">
              Summary totals include all severities
            </span>
          )}
        </div>
      )}

      <section aria-labelledby="threat-listing-heading" className="cs-card overflow-hidden">
        <div className="space-y-3 border-b border-[#E5E9F0] px-5 py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-full sm:w-72">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={localSearch || globalSearch}
                  onChange={(event) => {
                    setLocalSearch(event.target.value);
                    if (setGlobalSearch && globalSearch) setGlobalSearch('');
                  }}
                  placeholder="Filter loaded ID, summary, type..."
                  aria-label="Filter detections on this page"
                  className="cs-input h-9 w-full pl-8 pr-7 text-[13px]"
                />
                {(localSearch || globalSearch) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLocalSearch('');
                      if (setGlobalSearch) setGlobalSearch('');
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#1E2430]"
                    aria-label="Clear detection search"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <h3 id="threat-listing-heading" className="sr-only">
                Detection Queue
              </h3>

              <span className="text-xs text-[#64748B] tabular-nums">
                {filteredDetections.length} of {detections.length} loaded
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Filter detections by severity"
                className="inline-flex flex-wrap items-center rounded-lg border border-[#E5E9F0] bg-[#F3F5F8] p-0.5"
              >
                {SEVERITY_OPTIONS.map((option) => {
                  const active = severityFilter === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => handleSeverityChange(option.value)}
                      aria-pressed={active}
                      className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30 ${
                        active
                          ? 'bg-white text-[#1E2430] shadow-xs'
                          : 'text-[#64748B] hover:text-[#1E2430]'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              <select
                value={typeFilter}
                onChange={handleTypeChange}
                aria-label="Filter detections by analysis type"
                className="cs-input h-9 px-2.5 text-[12px] font-medium"
              >
                {TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="cs-btn-secondary h-9 px-3 text-[12px]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 px-6 py-14 text-sm text-[#64748B]">
            <Loader2 className="h-4 w-4 animate-spin text-[#2E5E96]" aria-hidden="true" />
            <span>Loading threat detections...</span>
          </div>
        ) : error ? (
          <div className="p-6">
            <StatePanel
              variant="error"
              title="Unable to load detections"
              description={error}
              actionLabel="Retry"
              onAction={() => loadDetections()}
            />
          </div>
        ) : detections.length === 0 ? (
          <div className="p-6">
            <StatePanel
              variant="empty"
              title={
                hasActiveFilters
                  ? 'No matching detections'
                  : 'No analysis records available yet.'
              }
              description={
                hasActiveFilters
                  ? 'No saved detections matched the selected severity or analysis type filter.'
                  : 'Completed URL, message, and screenshot analyses saved by the backend will appear here.'
              }
              actionLabel={hasActiveFilters ? 'Reset filters' : undefined}
              onAction={hasActiveFilters ? resetFilters : undefined}
            />
          </div>
        ) : filteredDetections.length === 0 ? (
          <div className="p-6">
            <StatePanel
              variant="empty"
              title="No matching detections on this page"
              description="Your current search term did not match any loaded detections."
              actionLabel="Reset filters"
              onAction={resetFilters}
            />
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#E5E9F0] bg-[#F8F9FB] text-[11px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                    <th className="px-5 py-2.5">Target Summary</th>
                    <th className="px-4 py-2.5">Severity</th>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5">Risk Score</th>
                    <th className="px-5 py-2.5 text-right">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF0F5]">
                  {filteredDetections.map((item) => {
                    const isExpanded = expandedId === item.id;
                    const severity = getSeverityMeta(item.risk_level);
                    const typeMeta = getAnalysisTypeMeta(item.analysis_type);
                    const TypeIcon = typeMeta.icon;
                    const hasScore =
                      item.risk_score !== null && item.risk_score !== undefined;

                    return (
                      <Fragment key={item.id}>
                        <tr
                          tabIndex={0}
                          aria-expanded={isExpanded}
                          onClick={() => toggleRow(item.id)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              toggleRow(item.id);
                            }
                          }}
                          className={`cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2E5E96]/40 ${
                            isExpanded ? 'bg-[#EDF4FB]/50' : 'hover:bg-[#F8F9FB]'
                          }`}
                        >
                          <td className="max-w-md px-5 py-3">
                            <div className="flex items-start gap-2">
                              <span className="mt-0.5 text-[#94A3B8]">
                                {isExpanded ? (
                                  <ChevronDown
                                    className="h-3.5 w-3.5 text-[#2E5E96]"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-medium text-[#1E2430]">
                                  {item.target_summary || 'No target summary available'}
                                </p>
                                <p className="mt-0.5 truncate font-mono text-[11px] text-[#64748B]">
                                  {item.id}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${severity.className}`}
                            >
                              {severity.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[#475569]">
                            <span className="inline-flex items-center gap-1.5">
                              <TypeIcon className="h-3.5 w-3.5 shrink-0 text-[#64748B]" aria-hidden="true" />
                              <span>{typeMeta.label}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 font-medium tabular-nums text-[#1E2430]">
                            {hasScore ? item.risk_score : '—'}
                          </td>
                          <td className="whitespace-nowrap px-5 py-3 text-right text-xs text-[#64748B]">
                            {formatDate(item.created_at)}
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-[#F8F9FB]">
                            <td colSpan={5} className="border-t border-[#EDF0F5] px-10 py-4">
                              <DetectionDetails
                                item={item}
                                detail={detailCache[item.id]}
                                loading={detailLoadingId === item.id}
                                error={detailErrors[item.id]}
                                onRetry={() => fetchDetail(item.id, { force: true })}
                              />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-[#EDF0F5] md:hidden">
              {filteredDetections.map((item) => {
                const isExpanded = expandedId === item.id;
                const severity = getSeverityMeta(item.risk_level);
                const typeMeta = getAnalysisTypeMeta(item.analysis_type);
                const hasScore =
                  item.risk_score !== null && item.risk_score !== undefined;

                return (
                  <article key={item.id} className="px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => toggleRow(item.id)}
                      className="w-full rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30"
                      aria-expanded={isExpanded}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${severity.className}`}
                        >
                          {severity.label}
                        </span>
                        <span className="text-[11px] text-[#64748B]">
                          {formatDate(item.created_at)}
                        </span>
                      </div>
                      <p className="mt-2 break-words text-[13.5px] font-medium text-[#1E2430]">
                        {item.target_summary || 'No target summary available'}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B]">
                        <span className="font-mono text-[11px]">{item.id}</span>
                        <span>{typeMeta.label}</span>
                        {hasScore && (
                          <span className="tabular-nums text-[#1E2430]">
                            Risk Score: {item.risk_score}
                          </span>
                        )}
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="mt-3 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3">
                        <DetectionDetails
                          item={item}
                          detail={detailCache[item.id]}
                          loading={detailLoadingId === item.id}
                          error={detailErrors[item.id]}
                          onRetry={() => fetchDetail(item.id, { force: true })}
                        />
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E9F0] bg-[#F8F9FB] px-5 py-3 text-xs text-[#64748B]">
                <span className="tabular-nums">
                  Page {page} of {totalPages}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedId(null);
                      setPage((prev) => Math.max(1, prev - 1));
                    }}
                    disabled={page <= 1 || loading}
                    className="cs-btn-secondary h-8 px-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Previous</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedId(null);
                      setPage((prev) => Math.min(totalPages, prev + 1));
                    }}
                    disabled={page >= totalPages || loading}
                    className="cs-btn-secondary h-8 px-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
