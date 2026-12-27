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
  Critical: 'border-[#EFCACA] bg-[#FDF2F2] text-[#A62626]',
  High: 'border-[#F2D2B8] bg-[#FEF5EE] text-[#A84A1A]',
  Medium: 'border-[#EAD9AE] bg-[#FCF8EC] text-[#8C6214]',
  Low: 'border-[#C9D8E8] bg-[#EEF3F9] text-[#315E91]',
};

const STATUS_DOT = {
  Active: 'bg-[#C53030]',
  Investigating: 'bg-[#C28B20]',
  Quarantined: 'bg-[#315E91]',
  Resolved: 'bg-[#2A855C]',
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
    const active = THREAT_DETECTIONS.filter(
      (item) => item.status === 'Active'
    ).length;

    return {
      total: THREAT_DETECTIONS.length,
      criticalOrHigh,
      active,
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
        badges={[
          { label: 'Demo Data Only', tone: 'amber' },
        ]}
        actions={<ViewStateToggle value={viewState} onChange={setViewState} />}
      />

      {/* Explicit static-data console disclaimer + inline summary strip */}
      <div className="flex flex-col gap-3 rounded-lg border border-[#EAD9AE] bg-[#FCF8EC] px-4 py-3 text-xs text-[#6B4A0E] md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-2 md:items-center">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8C6214] md:mt-0" aria-hidden="true" />
          <span>
            <strong className="font-semibold">Simulated catalog:</strong> All indicators use fictitious{' '}
            <code className="font-mono text-[11px]">.demo.local</code> hostnames and RFC 5737 test IP addresses.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] font-medium tabular-nums text-[#202938]">
          <span>{counts.total} total</span>
          <span className="text-[#A62626]">{counts.criticalOrHigh} critical/high</span>
          <span className="text-[#8C6214]">{counts.investigating} investigating</span>
          <span className="text-[#315E91]">{counts.quarantined} quarantined</span>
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
          {/* Console toolbar */}
          <div className="space-y-3 border-b border-[#E6E5DF] px-5 py-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative w-full sm:w-72">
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
                    placeholder="Filter ID, vector, asset, indicator..."
                    aria-label="Filter sample detections"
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
                      aria-label="Clear detection search"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <h3 id="threat-listing-heading" className="sr-only">
                  Sample Detection Queue
                </h3>

                <span className="text-xs text-[#697586] tabular-nums">
                  {filteredThreats.length} of {THREAT_DETECTIONS.length} sample entries
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Filter detections by severity"
                  className="inline-flex flex-wrap items-center rounded-md border border-[#E6E5DF] bg-[#F3F1EB] p-0.5"
                >
                  {SEVERITY_OPTIONS.map((severity) => {
                    const active = severityFilter === severity;
                    return (
                      <button
                        key={severity}
                        type="button"
                        onClick={() => setSeverityFilter(severity)}
                        aria-pressed={active}
                        className={`rounded-[5px] px-2.5 py-1 text-[11.5px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40 ${
                          active
                            ? 'bg-white text-[#202938] shadow-[0_1px_2px_rgba(32,41,56,0.08)]'
                            : 'text-[#697586] hover:text-[#202938]'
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
              {/* Desktop / tablet dense console table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E6E5DF] bg-[#F3F1EB]/75 text-[11px] font-semibold tracking-wide text-[#697586] uppercase">
                      <th className="px-5 py-2.5">Detection</th>
                      <th className="px-4 py-2.5">Severity</th>
                      <th className="px-4 py-2.5">Vector</th>
                      <th className="px-4 py-2.5">Sample Asset</th>
                      <th className="px-4 py-2.5">Indicator</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-5 py-2.5 text-right">Detected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEEDE8]">
                    {filteredThreats.map((item) => {
                      const isExpanded = expandedId === item.id;
                      return (
                        <Fragment key={item.id}>
                          <tr
                            onClick={() => toggleRow(item.id)}
                            className={`cursor-pointer transition-colors ${
                              isExpanded ? 'bg-[#EEF3F9]/45' : 'hover:bg-[#F8F7F3]'
                            }`}
                          >
                            <td className="px-5 py-3">
                              <div className="flex items-start gap-2">
                                <span className="mt-0.5 text-[#8892A2]">
                                  {isExpanded ? (
                                    <ChevronDown className="h-3.5 w-3.5 text-[#315E91]" aria-hidden="true" />
                                  ) : (
                                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                                  )}
                                </span>
                                <div>
                                  <p className="font-medium text-[#202938]">{item.name}</p>
                                  <p className="mt-0.5 font-mono text-[11px] text-[#8892A2]">
                                    {item.id}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex items-center rounded-[4px] border px-2 py-0.5 text-[11px] font-medium ${SEVERITY_STYLES[item.severity] || SEVERITY_STYLES.Low}`}
                              >
                                {item.severity}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-[#4B5565]">{item.vector}</td>
                            <td className="px-4 py-3 font-mono text-[11.5px] text-[#697586]">
                              {item.asset}
                            </td>
                            <td className="px-4 py-3 font-mono text-[11.5px] text-[#315E91]">
                              {item.indicator}
                            </td>
                            <td className="px-4 py-3">
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#202938]">
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[item.status] || 'bg-[#8892A2]'}`}
                                  aria-hidden="true"
                                />
                                {item.status}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-5 py-3 text-right text-xs text-[#697586]">
                              {item.firstSeen}
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-[#F8F7F3]">
                              <td colSpan={7} className="border-t border-[#EEEDE8] px-10 py-4">
                                <div className="grid gap-5 lg:grid-cols-3">
                                  <div className="space-y-3 lg:col-span-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-[11px] font-semibold tracking-wide text-[#697586] uppercase">
                                        Sample Summary
                                      </span>
                                      <DemoBadge label="No live containment" tone="slate" />
                                    </div>
                                    <p className="text-xs leading-relaxed text-[#4B5565]">
                                      {item.summary}
                                    </p>

                                    <div>
                                      <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-[#697586] uppercase">
                                        Illustrative Review Checklist
                                      </p>
                                      <ul className="space-y-1.5">
                                        {item.checklist.map((step) => (
                                          <li
                                            key={step}
                                            className="flex items-start gap-2 text-xs text-[#202938]"
                                          >
                                            <CheckCircle2
                                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#315E91]"
                                              aria-hidden="true"
                                            />
                                            <span>{step}</span>
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  </div>

                                  <div className="space-y-2.5 border-t border-[#E6E5DF] pt-3 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                                    <div className="flex items-center justify-between text-xs">
                                      <span className="text-[#697586]">Sample Confidence</span>
                                      <span className="font-semibold text-[#202938] tabular-nums">
                                        {item.confidence}%
                                      </span>
                                    </div>
                                    <div className="h-1.5 w-full overflow-hidden rounded-[2px] bg-[#E6E5DF]">
                                      <div
                                        className="h-full rounded-[2px] bg-[#315E91]"
                                        style={{ width: `${item.confidence}%` }}
                                      />
                                    </div>
                                    <dl className="space-y-1.5 pt-2 text-[11.5px]">
                                      <div className="flex justify-between gap-2">
                                        <dt className="text-[#697586]">Record ID</dt>
                                        <dd className="font-mono text-[#202938]">{item.id}</dd>
                                      </div>
                                      <div className="flex justify-between gap-2">
                                        <dt className="text-[#697586]">Indicator</dt>
                                        <dd className="font-mono text-[#315E91]">{item.indicator}</dd>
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

              {/* Mobile stacked rows */}
              <div className="divide-y divide-[#EEEDE8] md:hidden">
                {filteredThreats.map((item) => {
                  const isExpanded = expandedId === item.id;
                  return (
                    <article key={item.id} className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => toggleRow(item.id)}
                        className="w-full rounded-md text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40"
                        aria-expanded={isExpanded}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center rounded-[4px] border px-1.5 py-0.5 text-[11px] font-medium ${SEVERITY_STYLES[item.severity] || SEVERITY_STYLES.Low}`}
                          >
                            {item.severity}
                          </span>
                          <span className="text-[11px] text-[#697586]">{item.firstSeen}</span>
                        </div>
                        <p className="mt-2 text-[13.5px] font-medium text-[#202938]">
                          {item.name}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#697586]">
                          <span className="font-mono text-[11px] text-[#8892A2]">{item.id}</span>
                          <span>{item.vector}</span>
                          <span className="inline-flex items-center gap-1 text-[#202938]">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[item.status] || 'bg-[#8892A2]'}`}
                              aria-hidden="true"
                            />
                            {item.status}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="mt-3 space-y-2 rounded-md border border-[#E6E5DF] bg-[#F8F7F3] p-3 text-xs text-[#4B5565]">
                          <p className="font-mono text-[11px] text-[#697586]">
                            {item.asset} &middot; {item.indicator}
                          </p>
                          <p className="leading-relaxed">{item.summary}</p>
                          <div className="pt-1">
                            <p className="mb-1 text-[11px] font-semibold text-[#202938] tabular-nums">
                              Sample Confidence: {item.confidence}%
                            </p>
                            <div className="h-1.5 w-full overflow-hidden rounded-[2px] bg-[#E6E5DF]">
                              <div
                                className="h-full rounded-[2px] bg-[#315E91]"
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

              <div className="flex items-center gap-2 border-t border-[#E6E5DF] bg-[#F3F1EB]/60 px-5 py-2.5 text-[11px] text-[#697586]">
                <Info className="h-3.5 w-3.5 shrink-0 text-[#315E91]" aria-hidden="true" />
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
