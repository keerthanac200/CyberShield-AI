import { Fragment, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Info,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import ViewStateToggle from '../components/ViewStateToggle.jsx';
import StatePanel from '../components/StatePanel.jsx';
import DemoBadge from '../components/DemoBadge.jsx';
import { THREAT_DETECTIONS } from '../data/pagesData.js';

const SEVERITY_OPTIONS = ['All', 'Critical', 'High', 'Medium', 'Low'];
const STATUS_OPTIONS = ['All', 'Active', 'Investigating', 'Quarantined', 'Resolved'];

const SEVERITY_STYLES = {
  Critical: 'border-[#E6C2C2] bg-[#FAEDED] text-[#872B2B]',
  High: 'border-[#EED0D0] bg-[#FDF2F2] text-[#9B3B3B]',
  Medium: 'border-[#EBD9AE] bg-[#FDF8EC] text-[#826016]',
  Low: 'border-[#CBE3D7] bg-[#F0F7F4] text-[#246348]',
};

const STATUS_DOT = {
  Active: 'bg-[#B84A4A]',
  Investigating: 'bg-[#C29638]',
  Quarantined: 'bg-[#2E5E96]',
  Resolved: 'bg-[#3F8F6B]',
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

  const counts = useMemo(() => {
    const criticalOrHigh = THREAT_DETECTIONS.filter(
      (item) => item.severity === 'Critical' || item.severity === 'High'
    ).length;
    const quarantined = THREAT_DETECTIONS.filter(
      (item) => item.status === 'Quarantined'
    ).length;
    const investigating = THREAT_DETECTIONS.filter(
      (item) => item.status === 'Investigating'
    ).length;

    return {
      total: THREAT_DETECTIONS.length,
      criticalOrHigh,
      quarantined,
      investigating,
    };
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
    <div className="space-y-5">
      <PageHeaderBanner
        icon={ShieldAlert}
        title="Threat Detection"
        description="Structured triage console preview using static placeholder entries. Live sensor feeds, real-time monitoring, and automated containment are not connected."
        badges={[{ label: 'Preview Data Only', tone: 'slate' }]}
        actions={<ViewStateToggle value={viewState} onChange={setViewState} />}
      />

      <div className="flex flex-col gap-3 rounded-lg border border-[#E5E9F0] bg-[#F3F5F8] px-4 py-3 text-xs text-[#475569] md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-2 md:items-center">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2E5E96] md:mt-0" aria-hidden="true" />
          <span>
            <strong className="font-semibold text-[#1E2430]">Simulated preview catalog:</strong> All indicators use fictitious{' '}
            <code className="font-mono text-[11px]">.demo.local</code> hostnames and RFC 5737 test IP addresses.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] font-medium tabular-nums text-[#334155]">
          <span>{counts.total} total</span>
          <span className="text-[#872B2B]">{counts.criticalOrHigh} critical/high</span>
          <span className="text-[#826016]">{counts.investigating} investigating</span>
          <span className="text-[#2E5E96]">{counts.quarantined} quarantined</span>
        </div>
      </div>

      {viewState === 'loading' ? (
        <StatePanel
          variant="loading"
          isPreviewState
          title="Threat detection skeleton preview"
          description="Previewing loading placeholders for future detection API responses. No backend request is active."
          skeletonCount={5}
        />
      ) : viewState === 'error' ? (
        <StatePanel
          variant="error"
          isPreviewState
          title="Simulated detection feed error"
          description="Illustrates how an unavailable detection endpoint error will be surfaced to analysts."
          actionLabel="Return to sample data"
          onAction={() => setViewState('ready')}
        />
      ) : viewState === 'empty' ? (
        <StatePanel
          variant="empty"
          isPreviewState
          title="No sample detections queued"
          description="Illustrates the empty console state when a query window returns zero detections."
          actionLabel="Show sample detections"
          onAction={() => setViewState('ready')}
        />
      ) : (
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
                    placeholder="Filter ID, vector, asset, indicator..."
                    aria-label="Filter sample detections"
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
                  Sample Detection Queue
                </h3>

                <span className="text-xs text-[#64748B] tabular-nums">
                  {filteredThreats.length} of {THREAT_DETECTIONS.length} sample entries
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Filter detections by severity"
                  className="inline-flex flex-wrap items-center rounded-lg border border-[#E5E9F0] bg-[#F3F5F8] p-0.5"
                >
                  {SEVERITY_OPTIONS.map((severity) => {
                    const active = severityFilter === severity;
                    return (
                      <button
                        key={severity}
                        type="button"
                        onClick={() => setSeverityFilter(severity)}
                        aria-pressed={active}
                        className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30 ${
                          active
                            ? 'bg-white text-[#1E2430] shadow-xs'
                            : 'text-[#64748B] hover:text-[#1E2430]'
                        }`}
                      >
                        {severity}
                      </button>
                    );
                  })}
                </div>

                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  aria-label="Filter detections by status"
                  className="cs-input h-9 px-2.5 text-[12px] font-medium"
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
                    className="cs-btn-secondary h-9 px-3 text-[12px]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>
          </div>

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
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E5E9F0] bg-[#F8F9FB] text-[11px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                      <th className="px-5 py-2.5">Detection</th>
                      <th className="px-4 py-2.5">Severity</th>
                      <th className="px-4 py-2.5">Vector</th>
                      <th className="px-4 py-2.5">Sample Asset</th>
                      <th className="px-4 py-2.5">Indicator</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-5 py-2.5 text-right">Detected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF0F5]">
                    {filteredThreats.map((item) => {
                      const isExpanded = expandedId === item.id;
                      return (
                        <Fragment key={item.id}>
                          <tr
                            onClick={() => toggleRow(item.id)}
                            className={`cursor-pointer transition-colors ${
                              isExpanded ? 'bg-[#EDF4FB]/50' : 'hover:bg-[#F8F9FB]'
                            }`}
                          >
                            <td className="px-5 py-3">
                              <div className="flex items-start gap-2">
                                <span className="mt-0.5 text-[#94A3B8]">
                                  {isExpanded ? (
                                    <ChevronDown className="h-3.5 w-3.5 text-[#2E5E96]" aria-hidden="true" />
                                  ) : (
                                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                                  )}
                                </span>
                                <div>
                                  <p className="font-medium text-[#1E2430]">{item.name}</p>
                                  <p className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                                    {item.id}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${SEVERITY_STYLES[item.severity] || SEVERITY_STYLES.Low}`}
                              >
                                {item.severity}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-[#475569]">{item.vector}</td>
                            <td className="px-4 py-3 font-mono text-[11.5px] text-[#64748B]">
                              {item.asset}
                            </td>
                            <td className="px-4 py-3 font-mono text-[11.5px] text-[#2E5E96]">
                              {item.indicator}
                            </td>
                            <td className="px-4 py-3">
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E2430]">
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[item.status] || 'bg-[#94A3B8]'}`}
                                  aria-hidden="true"
                                />
                                {item.status}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-5 py-3 text-right text-xs text-[#64748B]">
                              {item.firstSeen}
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-[#F8F9FB]">
                              <td colSpan={7} className="border-t border-[#EDF0F5] px-10 py-4">
                                <div className="grid gap-5 lg:grid-cols-3">
                                  <div className="space-y-3 lg:col-span-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-[11px] font-semibold tracking-wide text-[#64748B] uppercase">
                                        Sample Summary
                                      </span>
                                      <DemoBadge label="No live containment" tone="slate" />
                                    </div>
                                    <p className="text-xs leading-relaxed text-[#475569]">
                                      {item.summary}
                                    </p>

                                    <div>
                                      <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-[#64748B] uppercase">
                                        Illustrative Review Checklist
                                      </p>
                                      <ul className="space-y-1.5">
                                        {item.checklist.map((step) => (
                                          <li
                                            key={step}
                                            className="flex items-start gap-2 text-xs text-[#1E2430]"
                                          >
                                            <CheckCircle2
                                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2E5E96]"
                                              aria-hidden="true"
                                            />
                                            <span>{step}</span>
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  </div>

                                  <div className="space-y-2.5 border-t border-[#E5E9F0] pt-3 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                                    <div className="flex items-center justify-between text-xs">
                                      <span className="text-[#64748B]">Sample Confidence</span>
                                      <span className="font-semibold text-[#1E2430] tabular-nums">
                                        {item.confidence}%
                                      </span>
                                    </div>
                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E5E9F0]">
                                      <div
                                        className="h-full rounded-full bg-[#2E5E96]"
                                        style={{ width: `${item.confidence}%` }}
                                      />
                                    </div>
                                    <dl className="space-y-1.5 pt-2 text-[11.5px]">
                                      <div className="flex justify-between gap-2">
                                        <dt className="text-[#64748B]">Record ID</dt>
                                        <dd className="font-mono text-[#1E2430]">{item.id}</dd>
                                      </div>
                                      <div className="flex justify-between gap-2">
                                        <dt className="text-[#64748B]">Indicator</dt>
                                        <dd className="font-mono text-[#2E5E96]">{item.indicator}</dd>
                                      </div>
                                    </dl>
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

              <div className="divide-y divide-[#EDF0F5] md:hidden">
                {filteredThreats.map((item) => {
                  const isExpanded = expandedId === item.id;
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
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${SEVERITY_STYLES[item.severity] || SEVERITY_STYLES.Low}`}
                          >
                            {item.severity}
                          </span>
                          <span className="text-[11px] text-[#64748B]">{item.firstSeen}</span>
                        </div>
                        <p className="mt-2 text-[13.5px] font-medium text-[#1E2430]">
                          {item.name}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B]">
                          <span className="font-mono text-[11px]">{item.id}</span>
                          <span>{item.vector}</span>
                          <span className="inline-flex items-center gap-1 text-[#1E2430]">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[item.status] || 'bg-[#94A3B8]'}`}
                              aria-hidden="true"
                            />
                            {item.status}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="mt-3 space-y-2 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3 text-xs text-[#475569]">
                          <p className="font-mono text-[11px] text-[#64748B]">
                            {item.asset} &middot; {item.indicator}
                          </p>
                          <p className="leading-relaxed">{item.summary}</p>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 border-t border-[#E5E9F0] bg-[#F8F9FB] px-5 py-2.5 text-[11px] text-[#64748B]">
                <Info className="h-3.5 w-3.5 shrink-0 text-[#2E5E96]" aria-hidden="true" />
                <span>
                  Detection entries and checklists are static UI placeholders. No live sensor feeds or automated containment actions are connected.
                </span>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
