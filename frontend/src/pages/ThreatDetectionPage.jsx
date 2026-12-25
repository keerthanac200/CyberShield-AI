import { Fragment, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import ViewStateToggle from '../components/ViewStateToggle.jsx';
import StatePanel from '../components/StatePanel.jsx';
import StatCard from '../components/StatCard.jsx';
import DemoBadge from '../components/DemoBadge.jsx';
import { THREAT_DETECTIONS } from '../data/pagesData.js';

const SEVERITY_OPTIONS = ['All', 'Critical', 'High', 'Medium', 'Low'];
const STATUS_OPTIONS = ['All', 'Active', 'Investigating', 'Quarantined', 'Resolved'];

const SEVERITY_STYLES = {
  Critical: 'border-rose-500/35 bg-rose-500/12 text-rose-300',
  High: 'border-orange-500/35 bg-orange-500/12 text-orange-300',
  Medium: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
  Low: 'border-cyan-500/35 bg-cyan-500/12 text-cyan-300',
};

const STATUS_DOT = {
  Active: 'bg-rose-400',
  Investigating: 'bg-amber-400',
  Quarantined: 'bg-cyan-400',
  Resolved: 'bg-emerald-400',
};

export default function ThreatDetectionPage() {
  const outletContext = useOutletContext() || {};
  const globalSearch = outletContext.searchQuery || '';
  const setGlobalSearch = outletContext.setSearchQuery;

  const [viewState, setViewState] = useState('ready');
  const [localSearch, setLocalSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [expandedId, setExpandedId] = useState(THREAT_DETECTIONS[0]?.id || null);

  const effectiveSearch = (localSearch || globalSearch).trim().toLowerCase();

  const summaryMetrics = useMemo(() => {
    const criticalOrHigh = THREAT_DETECTIONS.filter(
      (item) => item.severity === 'Critical' || item.severity === 'High'
    ).length;
    const quarantined = THREAT_DETECTIONS.filter(
      (item) => item.status === 'Quarantined'
    ).length;
    const investigating = THREAT_DETECTIONS.filter(
      (item) => item.status === 'Investigating'
    ).length;

    return [
      {
        id: 'total-sample',
        label: 'Sample Detections',
        value: String(THREAT_DETECTIONS.length),
        sublabel: 'Static catalog entries',
        trend: 'Demo preview dataset',
        trendTone: 'neutral',
        accent: 'blue',
        iconName: 'Server',
        badgeLabel: 'Sample',
      },
      {
        id: 'high-priority',
        label: 'Critical & High',
        value: String(criticalOrHigh),
        sublabel: 'Illustrative priority tier',
        trend: 'Requires review in workflow',
        trendTone: 'warning',
        accent: 'rose',
        iconName: 'AlertTriangle',
        badgeLabel: 'Sample',
      },
      {
        id: 'quarantined',
        label: 'Quarantined',
        value: String(quarantined),
        sublabel: 'Simulated isolated items',
        trend: 'Static status label',
        trendTone: 'positive',
        accent: 'cyan',
        iconName: 'ShieldCheck',
        badgeLabel: 'Sample',
      },
      {
        id: 'investigating',
        label: 'Investigating',
        value: String(investigating),
        sublabel: 'Placeholder open reviews',
        trend: 'No live queue attached',
        trendTone: 'neutral',
        accent: 'emerald',
        iconName: 'Activity',
        badgeLabel: 'Sample',
      },
    ];
  }, []);

  const filteredThreats = useMemo(() => {
    return THREAT_DETECTIONS.filter((item) => {
      if (severityFilter !== 'All' && item.severity !== severityFilter) {
        return false;
      }
      if (statusFilter !== 'All' && item.status !== statusFilter) {
        return false;
      }
      if (!effectiveSearch) return true;
      return (
        item.name.toLowerCase().includes(effectiveSearch) ||
        item.id.toLowerCase().includes(effectiveSearch) ||
        item.vector.toLowerCase().includes(effectiveSearch) ||
        item.asset.toLowerCase().includes(effectiveSearch) ||
        item.indicator.toLowerCase().includes(effectiveSearch) ||
        item.status.toLowerCase().includes(effectiveSearch)
      );
    });
  }, [severityFilter, statusFilter, effectiveSearch]);

  const hasActiveFilters =
    severityFilter !== 'All' || statusFilter !== 'All' || Boolean(localSearch || globalSearch);

  function resetFilters() {
    setLocalSearch('');
    if (setGlobalSearch) setGlobalSearch('');
    setSeverityFilter('All');
    setStatusFilter('All');
  }

  function toggleRow(id) {
    setExpandedId((prev) => (prev === id ? null : id));
  }

  return (
    <div className="space-y-6">
      <PageHeaderBanner
        icon={ShieldAlert}
        title="Threat Detection"
        description="Browse and filter static placeholder detections to review the triage layout, severity badges, and indicator detail panels. No live sensor feed is connected."
        badges={[
          { label: 'Sample Threat Catalog', tone: 'cyan' },
          { label: 'Static Placeholder Data', tone: 'amber' },
        ]}
        actions={<ViewStateToggle value={viewState} onChange={setViewState} />}
      />

      {/* Reusable KPI summary row */}
      <section aria-label="Sample detection summary">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {summaryMetrics.map((metric) => (
            <StatCard key={metric.id} metric={metric} />
          ))}
        </div>
      </section>

      {/* Main state-aware detection browser */}
      {viewState === 'loading' ? (
        <StatePanel
          variant="loading"
          isPreviewState
          title="Threat detection skeleton preview"
          description="Previewing how loading placeholders appear while future API responses are fetched. No backend request is active."
          skeletonCount={5}
        />
      ) : viewState === 'error' ? (
        <StatePanel
          variant="error"
          isPreviewState
          title="Simulated detection feed error"
          description="This UI preview demonstrates how an unavailable detection endpoint will be communicated clearly to analysts once backend integration begins."
          actionLabel="Return to sample data"
          onAction={() => setViewState('ready')}
        />
      ) : viewState === 'empty' ? (
        <StatePanel
          variant="empty"
          isPreviewState
          title="No sample detections queued"
          description="This empty state preview illustrates what analysts will see when a workspace or time window contains zero detections."
          actionLabel="Show sample detections"
          onAction={() => setViewState('ready')}
        />
      ) : (
        <section
          aria-labelledby="threat-listing-heading"
          className="overflow-hidden rounded-2xl border border-navy-700/80 bg-navy-900/85 shadow-lg shadow-black/20"
        >
          {/* Filter & search toolbar */}
          <div className="space-y-4 border-b border-navy-700/70 p-5 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3
                    id="threat-listing-heading"
                    className="text-base font-semibold tracking-tight text-white"
                  >
                    Detection Queue
                  </h3>
                  <DemoBadge label="Sample Data" tone="amber" />
                </div>
                <p className="text-xs text-slate-400">
                  Showing{' '}
                  <span className="font-semibold text-slate-200 tabular-nums">
                    {filteredThreats.length}
                  </span>{' '}
                  of{' '}
                  <span className="font-semibold text-slate-200 tabular-nums">
                    {THREAT_DETECTIONS.length}
                  </span>{' '}
                  placeholder entries. Click any row to expand sample guidance.
                </p>
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-navy-600 bg-navy-850 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:text-cyan-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset filters</span>
                </button>
              )}
            </div>

            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              {/* Search input */}
              <div className="relative w-full lg:max-w-sm">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={localSearch || globalSearch}
                  onChange={(event) => {
                    setLocalSearch(event.target.value);
                    if (setGlobalSearch && globalSearch) setGlobalSearch('');
                  }}
                  placeholder="Filter by ID, vector, asset, or indicator..."
                  aria-label="Filter sample detections"
                  className="h-9 w-full rounded-lg border border-navy-700 bg-navy-950/80 pl-9 pr-8 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                />
                {(localSearch || globalSearch) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLocalSearch('');
                      if (setGlobalSearch) setGlobalSearch('');
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                    aria-label="Clear detection search"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {/* Severity pills */}
                <div
                  role="group"
                  aria-label="Filter detections by severity"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {SEVERITY_OPTIONS.map((severity) => {
                    const active = severityFilter === severity;
                    return (
                      <button
                        key={severity}
                        type="button"
                        onClick={() => setSeverityFilter(severity)}
                        aria-pressed={active}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                          active
                            ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                            : 'border-navy-700/80 bg-navy-950/60 text-slate-400 hover:border-navy-600 hover:text-slate-200'
                        }`}
                      >
                        {severity}
                      </button>
                    );
                  })}
                </div>

                {/* Status select */}
                <label className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="sr-only">Filter by status</span>
                  <select
                    value={statusFilter}
                    onChange={(event) => setStatusFilter(event.target.value)}
                    aria-label="Filter detections by status"
                    className="h-8 rounded-lg border border-navy-700 bg-navy-950/80 px-2.5 text-xs font-medium text-slate-200 focus:border-cyan-500/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                  >
                    {STATUS_OPTIONS.map((status) => (
                      <option key={status} value={status} className="bg-navy-900">
                        Status: {status}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </div>

          {/* Filtered empty state vs table/cards */}
          {filteredThreats.length === 0 ? (
            <div className="p-6">
              <StatePanel
                variant="empty"
                title="No matching sample detections"
                description="Your current search term, severity, or status filter did not match any static placeholder entries."
                actionLabel="Reset filters"
                onAction={resetFilters}
              />
            </div>
          ) : (
            <>
              {/* Desktop / tablet table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-navy-700/70 bg-navy-950/50 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <th className="px-6 py-3.5">Detection</th>
                      <th className="px-4 py-3.5">Severity</th>
                      <th className="px-4 py-3.5">Vector</th>
                      <th className="px-4 py-3.5">Sample Asset</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-6 py-3.5 text-right">Detected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-700/50">
                    {filteredThreats.map((item) => {
                      const isExpanded = expandedId === item.id;
                      return (
                        <Fragment key={item.id}>
                          <tr
                            onClick={() => toggleRow(item.id)}
                            className="cursor-pointer transition-colors hover:bg-navy-850/70"
                          >
                            <td className="px-6 py-4">
                              <div className="flex items-start gap-2.5">
                                <span className="mt-0.5 text-slate-500">
                                  {isExpanded ? (
                                    <ChevronUp
                                      className="h-4 w-4 text-cyan-400"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                                  )}
                                </span>
                                <div>
                                  <p className="font-medium text-slate-100">{item.name}</p>
                                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                                    {item.id} &bull; Indicator: {item.indicator}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-4">
                              <span
                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${SEVERITY_STYLES[item.severity] || SEVERITY_STYLES.Low}`}
                              >
                                {item.severity}
                              </span>
                            </td>
                            <td className="px-4 py-4 text-slate-300">{item.vector}</td>
                            <td className="px-4 py-4 font-mono text-xs text-slate-400">
                              {item.asset}
                            </td>
                            <td className="px-4 py-4">
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200">
                                <span
                                  className={`h-2 w-2 rounded-full ${STATUS_DOT[item.status] || 'bg-slate-400'}`}
                                  aria-hidden="true"
                                />
                                {item.status}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-6 py-4 text-right text-xs text-slate-400">
                              {item.firstSeen}
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-navy-950/60">
                              <td colSpan={6} className="px-10 py-5">
                                <div className="grid gap-5 lg:grid-cols-3">
                                  <div className="space-y-2 lg:col-span-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                                        Sample Summary
                                      </span>
                                      <DemoBadge
                                        label="No live action connected"
                                        tone="slate"
                                      />
                                    </div>
                                    <p className="text-xs leading-relaxed text-slate-300">
                                      {item.summary}
                                    </p>

                                    <div className="pt-2">
                                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                        Illustrative Review Checklist
                                      </p>
                                      <ul className="space-y-1.5">
                                        {item.checklist.map((step) => (
                                          <li
                                            key={step}
                                            className="flex items-start gap-2 text-xs text-slate-300"
                                          >
                                            <CheckCircle2
                                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400"
                                              aria-hidden="true"
                                            />
                                            <span>{step}</span>
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  </div>

                                  <div className="space-y-3 rounded-xl border border-navy-700/70 bg-navy-900/80 p-4">
                                    <div className="flex items-center justify-between text-xs">
                                      <span className="text-slate-400">
                                        Sample Confidence
                                      </span>
                                      <span className="font-semibold text-white tabular-nums">
                                        {item.confidence}%
                                      </span>
                                    </div>
                                    <div className="h-2 w-full overflow-hidden rounded-full bg-navy-800">
                                      <div
                                        className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400"
                                        style={{ width: `${item.confidence}%` }}
                                      />
                                    </div>
                                    <div className="border-t border-navy-700/60 pt-3 text-[11px] leading-relaxed text-slate-400">
                                      <span className="font-semibold text-slate-300">
                                        Indicator:{' '}
                                      </span>
                                      <span className="font-mono text-cyan-300">
                                        {item.indicator}
                                      </span>
                                      <p className="mt-1">
                                        Uses fictitious documentation addresses only.
                                      </p>
                                    </div>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile stacked cards */}
              <div className="divide-y divide-navy-700/60 md:hidden">
                {filteredThreats.map((item) => {
                  const isExpanded = expandedId === item.id;
                  return (
                    <article key={item.id} className="p-4">
                      <button
                        type="button"
                        onClick={() => toggleRow(item.id)}
                        className="w-full rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                        aria-expanded={isExpanded}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${SEVERITY_STYLES[item.severity] || SEVERITY_STYLES.Low}`}
                          >
                            {item.severity}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {item.firstSeen}
                          </span>
                        </div>
                        <p className="mt-2 text-sm font-medium text-slate-100">
                          {item.name}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                          <span className="font-mono text-[11px] text-slate-500">
                            {item.id}
                          </span>
                          <span>{item.vector}</span>
                          <span className="inline-flex items-center gap-1 text-slate-300">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[item.status] || 'bg-slate-400'}`}
                              aria-hidden="true"
                            />
                            {item.status}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="mt-3 space-y-2.5 rounded-xl border border-navy-700/60 bg-navy-950/70 p-3 text-xs text-slate-300">
                          <p className="font-mono text-[11px] text-slate-400">
                            Asset: {item.asset} &bull; {item.indicator}
                          </p>
                          <p className="leading-relaxed">{item.summary}</p>
                          <div className="pt-1">
                            <p className="mb-1 text-[11px] font-semibold text-cyan-300">
                              Sample Confidence: {item.confidence}%
                            </p>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-navy-800">
                              <div
                                className="h-full rounded-full bg-cyan-400"
                                style={{ width: `${item.confidence}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>

              {/* Footer disclaimer */}
              <div className="flex items-center gap-2 border-t border-navy-700/60 bg-navy-950/40 px-5 py-3 text-[11px] text-slate-400 sm:px-6">
                <Info className="h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden="true" />
                <span>
                  Detection entries and remediation checklists are static UI placeholders.
                  Automated containment actions are disabled until backend integration.
                </span>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
