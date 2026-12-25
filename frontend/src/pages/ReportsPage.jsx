import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  CalendarClock,
  CheckCircle2,
  Download,
  FileBarChart2,
  FileText,
  Info,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import ViewStateToggle from '../components/ViewStateToggle.jsx';
import StatePanel from '../components/StatePanel.jsx';
import StatCard from '../components/StatCard.jsx';
import DemoBadge from '../components/DemoBadge.jsx';
import { SECURITY_REPORTS } from '../data/pagesData.js';

const TYPE_OPTIONS = ['All', 'Executive', 'Threat Summary', 'Compliance', 'Incident', 'Posture'];
const STATUS_OPTIONS = ['All', 'Ready', 'Review Required', 'Draft', 'Scheduled'];

const STATUS_STYLES = {
  Ready: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
  'Review Required': 'border-amber-500/35 bg-amber-500/12 text-amber-300',
  Draft: 'border-slate-500/40 bg-slate-700/35 text-slate-300',
  Scheduled: 'border-blue-500/35 bg-blue-500/12 text-blue-300',
};

export default function ReportsPage() {
  const outletContext = useOutletContext() || {};
  const globalSearch = outletContext.searchQuery || '';
  const setGlobalSearch = outletContext.setSearchQuery;

  const [viewState, setViewState] = useState('ready');
  const [typeFilter, setTypeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [localSearch, setLocalSearch] = useState('');
  const [selectedReport, setSelectedReport] = useState(null);

  const effectiveSearch = (localSearch || globalSearch).trim().toLowerCase();

  // Close report detail modal on Escape key
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') setSelectedReport(null);
    }
    if (selectedReport) {
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [selectedReport]);

  const summaryMetrics = useMemo(() => {
    const readyCount = SECURITY_REPORTS.filter((r) => r.status === 'Ready').length;
    const draftCount = SECURITY_REPORTS.filter(
      (r) => r.status === 'Draft' || r.status === 'Review Required'
    ).length;
    const scheduledCount = SECURITY_REPORTS.filter((r) => r.status === 'Scheduled').length;

    return [
      {
        id: 'total-reports',
        label: 'Sample Reports',
        value: String(SECURITY_REPORTS.length),
        sublabel: 'Static template catalog',
        trend: 'Demo preview entries',
        trendTone: 'neutral',
        accent: 'blue',
        iconName: 'Server',
        badgeLabel: 'Sample',
      },
      {
        id: 'ready-reports',
        label: 'Ready',
        value: String(readyCount),
        sublabel: 'Illustrative ready status',
        trend: 'Download disabled in preview',
        trendTone: 'positive',
        accent: 'emerald',
        iconName: 'ShieldCheck',
        badgeLabel: 'Sample',
      },
      {
        id: 'draft-reports',
        label: 'Draft / Review',
        value: String(draftCount),
        sublabel: 'Pending placeholder sign-off',
        trend: 'Sample workflow labels',
        trendTone: 'warning',
        accent: 'rose',
        iconName: 'AlertTriangle',
        badgeLabel: 'Sample',
      },
      {
        id: 'scheduled-reports',
        label: 'Scheduled',
        value: String(scheduledCount),
        sublabel: 'Illustrative future cadence',
        trend: 'No active scheduler',
        trendTone: 'neutral',
        accent: 'cyan',
        iconName: 'Activity',
        badgeLabel: 'Sample',
      },
    ];
  }, []);

  const filteredReports = useMemo(() => {
    return SECURITY_REPORTS.filter((report) => {
      if (typeFilter !== 'All' && report.type !== typeFilter) return false;
      if (statusFilter !== 'All' && report.status !== statusFilter) return false;
      if (!effectiveSearch) return true;
      return (
        report.title.toLowerCase().includes(effectiveSearch) ||
        report.id.toLowerCase().includes(effectiveSearch) ||
        report.type.toLowerCase().includes(effectiveSearch) ||
        report.summary.toLowerCase().includes(effectiveSearch) ||
        report.status.toLowerCase().includes(effectiveSearch)
      );
    });
  }, [typeFilter, statusFilter, effectiveSearch]);

  const hasActiveFilters =
    typeFilter !== 'All' || statusFilter !== 'All' || Boolean(localSearch || globalSearch);

  function resetFilters() {
    setTypeFilter('All');
    setStatusFilter('All');
    setLocalSearch('');
    if (setGlobalSearch) setGlobalSearch('');
  }

  return (
    <div className="space-y-6">
      <PageHeaderBanner
        icon={FileBarChart2}
        title="Reports"
        description="Inspect sample security report cards, status labels, and structured report outlines. File generation and downloads will be wired up in a future backend stage."
        badges={[
          { label: 'Sample Report Catalog', tone: 'cyan' },
          { label: 'Exports Not Connected', tone: 'amber' },
        ]}
        actions={<ViewStateToggle value={viewState} onChange={setViewState} />}
      />

      <section aria-label="Sample report counts">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {summaryMetrics.map((metric) => (
            <StatCard key={metric.id} metric={metric} />
          ))}
        </div>
      </section>

      {viewState === 'loading' ? (
        <StatePanel
          variant="loading"
          isPreviewState
          title="Reports catalog skeleton preview"
          description="Demonstrating the loading state for future report listings. No backend query is active."
          skeletonCount={4}
        />
      ) : viewState === 'error' ? (
        <StatePanel
          variant="error"
          isPreviewState
          title="Simulated reports fetch error"
          description="Shows how an unavailable report service error will be presented clearly once connected."
          actionLabel="Return to sample reports"
          onAction={() => setViewState('ready')}
        />
      ) : viewState === 'empty' ? (
        <StatePanel
          variant="empty"
          isPreviewState
          title="No reports generated yet"
          description="Preview of the empty state before a workspace produces its first security report."
          actionLabel="Show sample reports"
          onAction={() => setViewState('ready')}
        />
      ) : (
        <div className="space-y-5">
          {/* Filter bar */}
          <section
            aria-label="Report filters"
            className="rounded-2xl border border-navy-700/80 bg-navy-900/85 p-4 shadow-lg shadow-black/20 sm:p-5"
          >
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full lg:max-w-xs">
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
                  placeholder="Search sample reports..."
                  aria-label="Search sample reports"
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
                    aria-label="Clear report search"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Filter reports by category"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {TYPE_OPTIONS.map((type) => {
                    const active = typeFilter === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setTypeFilter(type)}
                        aria-pressed={active}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                          active
                            ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                            : 'border-navy-700/80 bg-navy-950/60 text-slate-400 hover:border-navy-600 hover:text-slate-200'
                        }`}
                      >
                        {type}
                      </button>
                    );
                  })}
                </div>

                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  aria-label="Filter reports by status"
                  className="h-8 rounded-lg border border-navy-700 bg-navy-950/80 px-2.5 text-xs font-medium text-slate-200 focus:border-cyan-500/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                >
                  {STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status} className="bg-navy-900">
                      Status: {status}
                    </option>
                  ))}
                </select>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-navy-600 bg-navy-850 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-cyan-200"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Report Cards Grid */}
          {filteredReports.length === 0 ? (
            <StatePanel
              variant="empty"
              title="No matching sample reports"
              description="Try clearing the search query or selecting a different report type or status."
              actionLabel="Reset filters"
              onAction={resetFilters}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredReports.map((report) => (
                <article
                  key={report.id}
                  className="group flex flex-col rounded-2xl border border-navy-700/80 bg-navy-900/85 p-5 shadow-lg shadow-black/20 transition-all duration-200 hover:border-cyan-500/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/12 text-cyan-400 ring-1 ring-cyan-500/25">
                      {report.status === 'Scheduled' ? (
                        <CalendarClock className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <FileText className="h-5 w-5" aria-hidden="true" />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${STATUS_STYLES[report.status] || STATUS_STYLES.Draft}`}
                      >
                        {report.status}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                      <span className="font-mono text-slate-500">{report.id}</span>
                      <span>&bull;</span>
                      <span>{report.type}</span>
                      <DemoBadge label="Sample" tone="slate" />
                    </div>
                    <h3 className="text-base font-semibold tracking-tight text-white">
                      {report.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-400">
                      {report.summary}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-navy-700/60 pt-4">
                    <div className="text-[11px] text-slate-400">
                      <p className="font-medium text-slate-300">{report.format} &bull; {report.sizeLabel}</p>
                      <p className="mt-0.5">{report.generatedLabel}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedReport(report)}
                      className="rounded-xl border border-cyan-500/40 bg-cyan-500/12 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    >
                      View details
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Report Detail Modal */}
      {selectedReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-detail-title"
        >
          <div
            className="fixed inset-0 bg-[#030712]/75 backdrop-blur-xs"
            onClick={() => setSelectedReport(null)}
            aria-hidden="true"
          />

          <div className="relative z-10 max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-navy-600 bg-[#0a1428] p-6 shadow-2xl shadow-black/70">
            <div className="flex items-start justify-between gap-4 border-b border-navy-700/70 pb-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-slate-400">
                    {selectedReport.id}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLES[selectedReport.status] || STATUS_STYLES.Draft}`}
                  >
                    {selectedReport.status}
                  </span>
                  <DemoBadge label="Sample Detail" tone="amber" />
                </div>
                <h3
                  id="report-detail-title"
                  className="text-lg font-bold tracking-tight text-white"
                >
                  {selectedReport.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-navy-800 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                aria-label="Close report details"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 space-y-5">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-navy-700/70 bg-navy-950/60 p-4 text-xs sm:grid-cols-3">
                <div>
                  <p className="text-slate-500">Category</p>
                  <p className="mt-0.5 font-medium text-slate-200">{selectedReport.type}</p>
                </div>
                <div>
                  <p className="text-slate-500">Format</p>
                  <p className="mt-0.5 font-medium text-slate-200">{selectedReport.format}</p>
                </div>
                <div>
                  <p className="text-slate-500">Owner</p>
                  <p className="mt-0.5 font-medium text-slate-200">{selectedReport.author}</p>
                </div>
                <div className="col-span-2 sm:col-span-3">
                  <p className="text-slate-500">Reporting Window</p>
                  <p className="mt-0.5 font-medium text-slate-200">{selectedReport.period}</p>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Summary
                </h4>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">
                  {selectedReport.summary}
                </p>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Key Sample Highlights
                </h4>
                <ul className="mt-2 space-y-2">
                  {selectedReport.highlights.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-xs text-slate-300"
                    >
                      <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Planned Document Outline
                </h4>
                <ol className="mt-2 grid gap-2 sm:grid-cols-2">
                  {selectedReport.sections.map((section, idx) => (
                    <li
                      key={section}
                      className="rounded-lg border border-navy-700/60 bg-navy-900/90 px-3 py-2 text-xs text-slate-200"
                    >
                      <span className="mr-1.5 font-mono text-[11px] text-cyan-400">
                        {idx + 1}.
                      </span>
                      {section}
                    </li>
                  ))}
                </ol>
              </div>

              <div className="flex flex-col gap-3 rounded-xl border border-cyan-500/20 bg-navy-950/70 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-400">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
                  <span>
                    File export is disabled until backend report generation is connected.
                  </span>
                </div>
                <button
                  type="button"
                  disabled
                  className="inline-flex shrink-0 cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border border-navy-700 bg-navy-850 px-3 py-1.5 text-xs font-medium text-slate-500"
                  title="Export requires backend integration"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Export unavailable</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
