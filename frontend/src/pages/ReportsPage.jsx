import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  Eye,
  FileBarChart2,
  Info,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import ViewStateToggle from '../components/ViewStateToggle.jsx';
import StatePanel from '../components/StatePanel.jsx';
import DemoBadge from '../components/DemoBadge.jsx';
import { SECURITY_REPORTS } from '../data/pagesData.js';

const TYPE_OPTIONS = ['All', 'Executive', 'Threat Summary', 'Compliance', 'Incident', 'Posture'];
const STATUS_OPTIONS = ['All', 'Ready', 'Review Required', 'Draft', 'Scheduled'];

const STATUS_STYLES = {
  Ready: 'border-[#C5E0D0] bg-[#F1F8F4] text-[#1D6B48]',
  'Review Required': 'border-[#EAD9AE] bg-[#FCF8EC] text-[#8C6214]',
  Draft: 'border-[#E6E5DF] bg-[#F3F1EB] text-[#4B5565]',
  Scheduled: 'border-[#C9D8E8] bg-[#EEF3F9] text-[#315E91]',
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

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') setSelectedReport(null);
    }
    if (selectedReport) {
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [selectedReport]);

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

  const readyCount = SECURITY_REPORTS.filter((r) => r.status === 'Ready').length;
  const draftCount = SECURITY_REPORTS.filter(
    (r) => r.status === 'Draft' || r.status === 'Review Required'
  ).length;
  const scheduledCount = SECURITY_REPORTS.filter((r) => r.status === 'Scheduled').length;

  return (
    <div className="space-y-5">
      <PageHeaderBanner
        icon={FileBarChart2}
        title="Reports"
        description="Structured catalog of sample security report templates and outlines. Actual report generation and file downloads are not connected."
        badges={[
          { label: 'Sample Catalog', tone: 'amber' },
          { label: 'Exports Unavailable', tone: 'slate' },
        ]}
        actions={<ViewStateToggle value={viewState} onChange={setViewState} />}
      />

      {/* Explicit disclaimer + compact inline counts */}
      <div className="flex flex-col gap-2.5 rounded-lg border border-[#EAD9AE] bg-[#FCF8EC] px-4 py-3 text-xs text-[#6B4A0E] md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-2 md:items-center">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8C6214] md:mt-0" aria-hidden="true" />
          <span>
            <strong className="font-semibold">Placeholder catalog:</strong> Report generation, scheduling, and file downloads are disabled until backend integration.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] font-medium tabular-nums text-[#202938]">
          <span>{SECURITY_REPORTS.length} templates</span>
          <span className="text-[#1D6B48]">{readyCount} ready</span>
          <span className="text-[#8C6214]">{draftCount} draft/review</span>
          <span className="text-[#315E91]">{scheduledCount} scheduled</span>
        </div>
      </div>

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
        <section aria-label="Sample report catalog" className="cs-card overflow-hidden">
          {/* Toolbar */}
          <div className="flex flex-col gap-3 border-b border-[#E6E5DF] px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-xs">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8892A2]"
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
                className="cs-input h-8 w-full pl-8 pr-7 text-[13px]"
              />
              {(localSearch || globalSearch) && (
                <button
                  type="button"
                  onClick={() => {
                    setLocalSearch('');
                    if (setGlobalSearch) setGlobalSearch('');
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8892A2] hover:text-[#202938]"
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
                className="inline-flex flex-wrap items-center rounded-md border border-[#E6E5DF] bg-[#F3F1EB] p-0.5"
              >
                {TYPE_OPTIONS.map((type) => {
                  const active = typeFilter === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setTypeFilter(type)}
                      aria-pressed={active}
                      className={`rounded-[5px] px-2.5 py-1 text-[11.5px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40 ${
                        active
                          ? 'bg-white text-[#202938] shadow-[0_1px_2px_rgba(32,41,56,0.08)]'
                          : 'text-[#697586] hover:text-[#202938]'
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
                className="cs-input h-8 px-2.5 text-[12px] font-medium"
              >
                {STATUS_OPTIONS.map((status) => (
                  <option key={status} value={status}>
                    Status: {status}
                  </option>
                ))}
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="cs-btn-secondary h-8 px-2.5 text-[12px]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>

          {filteredReports.length === 0 ? (
            <div className="p-6">
              <StatePanel
                variant="empty"
                title="No matching sample reports"
                description="Try clearing the search query or selecting a different report type or status."
                actionLabel="Reset filters"
                onAction={resetFilters}
              />
            </div>
          ) : (
            <>
              {/* Desktop / tablet structured report table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E6E5DF] bg-[#F3F1EB]/75 text-[11px] font-semibold tracking-wide text-[#697586] uppercase">
                      <th className="px-5 py-2.5">ID</th>
                      <th className="px-4 py-2.5">Report Title</th>
                      <th className="px-4 py-2.5">Category</th>
                      <th className="px-4 py-2.5">Format / Size</th>
                      <th className="px-4 py-2.5">Period</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-5 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEEDE8]">
                    {filteredReports.map((report) => (
                      <tr
                        key={report.id}
                        className="transition-colors hover:bg-[#F8F7F3]"
                      >
                        <td className="whitespace-nowrap px-5 py-3.5 font-mono text-[11.5px] text-[#697586]">
                          {report.id}
                        </td>
                        <td className="max-w-sm px-4 py-3.5">
                          <p className="font-medium text-[#202938]">{report.title}</p>
                          <p className="mt-0.5 line-clamp-1 text-xs text-[#697586]">
                            {report.summary}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-[#4B5565]">
                          {report.type}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs text-[#4B5565]">
                          <span className="font-mono font-medium text-[#202938]">
                            {report.format}
                          </span>
                          <span className="mx-1.5 text-[#D4D2C9]">&middot;</span>
                          <span className="text-[#697586]">{report.sizeLabel}</span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs text-[#697586]">
                          {report.generatedLabel}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <span
                            className={`inline-flex items-center rounded-[4px] border px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLES[report.status] || STATUS_STYLES.Draft}`}
                          >
                            {report.status}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedReport(report)}
                            className="cs-btn-secondary h-7 px-2.5 text-[11.5px]"
                          >
                            <Eye className="h-3.5 w-3.5 text-[#315E91]" aria-hidden="true" />
                            <span>Inspect</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile compact list */}
              <div className="divide-y divide-[#EEEDE8] md:hidden">
                {filteredReports.map((report) => (
                  <article key={report.id} className="space-y-2.5 px-4 py-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[#697586]">
                        {report.id} &middot; {report.type}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-[4px] border px-1.5 py-0.5 text-[11px] font-medium ${STATUS_STYLES[report.status] || STATUS_STYLES.Draft}`}
                      >
                        {report.status}
                      </span>
                    </div>
                    <div>
                      <h3 className="text-[13.5px] font-semibold text-[#202938]">
                        {report.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#697586]">
                        {report.summary}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11.5px] text-[#697586]">
                        {report.format} &middot; {report.sizeLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedReport(report)}
                        className="cs-btn-secondary h-7 px-2.5 text-[11.5px]"
                      >
                        <Eye className="h-3.5 w-3.5 text-[#315E91]" aria-hidden="true" />
                        <span>Inspect</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-[#E6E5DF] bg-[#F3F1EB]/60 px-5 py-2.5 text-[11px] text-[#697586]">
                <span>
                  Showing {filteredReports.length} of {SECURITY_REPORTS.length} sample report entries
                </span>
                <DemoBadge label="Exports disabled" tone="slate" />
              </div>
            </>
          )}
        </section>
      )}

      {/* Report detail modal */}
      {selectedReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-detail-title"
        >
          <div
            className="fixed inset-0 bg-[#202938]/30"
            onClick={() => setSelectedReport(null)}
            aria-hidden="true"
          />

          <div
            className="relative z-10 max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-lg border border-[#E6E5DF] bg-white p-6"
            style={{ boxShadow: '0 16px 40px rgba(32, 41, 56, 0.16), 0 2px 8px rgba(32, 41, 56, 0.06)' }}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#EEEDE8] pb-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-[#697586]">
                    {selectedReport.id}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-[4px] border px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLES[selectedReport.status] || STATUS_STYLES.Draft}`}
                  >
                    {selectedReport.status}
                  </span>
                  <DemoBadge label="Sample Detail" tone="amber" />
                </div>
                <h3
                  id="report-detail-title"
                  className="text-lg font-semibold tracking-[-0.01em] text-[#202938]"
                >
                  {selectedReport.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                className="rounded-md p-1.5 text-[#697586] hover:bg-[#F3F1EB] hover:text-[#202938] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40"
                aria-label="Close report details"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 space-y-5">
              <dl className="grid grid-cols-2 gap-3 rounded-md border border-[#E6E5DF] bg-[#F8F7F3] p-4 text-xs sm:grid-cols-3">
                <div>
                  <dt className="text-[#697586]">Category</dt>
                  <dd className="mt-0.5 font-medium text-[#202938]">{selectedReport.type}</dd>
                </div>
                <div>
                  <dt className="text-[#697586]">Format</dt>
                  <dd className="mt-0.5 font-mono font-medium text-[#202938]">
                    {selectedReport.format}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#697586]">Owner</dt>
                  <dd className="mt-0.5 font-medium text-[#202938]">{selectedReport.author}</dd>
                </div>
                <div className="col-span-2 sm:col-span-3">
                  <dt className="text-[#697586]">Reporting Window</dt>
                  <dd className="mt-0.5 font-medium text-[#202938]">{selectedReport.period}</dd>
                </div>
              </dl>

              <div>
                <h4 className="text-[11px] font-semibold tracking-wide text-[#697586] uppercase">
                  Summary
                </h4>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#4B5565]">
                  {selectedReport.summary}
                </p>
              </div>

              <div>
                <h4 className="text-[11px] font-semibold tracking-wide text-[#697586] uppercase">
                  Key Sample Highlights
                </h4>
                <ul className="mt-2 space-y-1.5">
                  {selectedReport.highlights.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-xs leading-relaxed text-[#202938]"
                    >
                      <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#315E91]"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h4 className="text-[11px] font-semibold tracking-wide text-[#697586] uppercase">
                  Planned Document Outline
                </h4>
                <ol className="mt-2 grid gap-2 sm:grid-cols-2">
                  {selectedReport.sections.map((section, idx) => (
                    <li
                      key={section}
                      className="rounded-md border border-[#E6E5DF] bg-[#F8F7F3] px-3 py-2 text-xs text-[#202938]"
                    >
                      <span className="mr-1.5 font-mono text-[11px] font-medium text-[#315E91]">
                        {idx + 1}.
                      </span>
                      {section}
                    </li>
                  ))}
                </ol>
              </div>

              <div className="flex flex-col gap-3 rounded-md border border-[#E6E5DF] bg-[#F3F1EB]/70 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2 text-[11.5px] leading-relaxed text-[#4B5565]">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#315E91]" aria-hidden="true" />
                  <span>
                    File export is disabled until backend report generation is connected.
                  </span>
                </div>
                <button
                  type="button"
                  disabled
                  className="cs-btn-secondary h-8 shrink-0 px-3 text-xs"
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
