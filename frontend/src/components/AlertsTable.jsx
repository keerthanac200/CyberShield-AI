import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, ShieldAlert } from 'lucide-react';
import DemoBadge from './DemoBadge.jsx';

const SEVERITY_FILTERS = ['All', 'Critical', 'High', 'Medium', 'Low'];

const SEVERITY_STYLES = {
  Critical: 'border-rose-500/35 bg-rose-500/12 text-rose-300',
  High: 'border-orange-500/35 bg-orange-500/12 text-orange-300',
  Medium: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
  Low: 'border-cyan-500/35 bg-cyan-500/12 text-cyan-300',
};

const STATUS_DOT = {
  Open: 'bg-rose-400',
  Investigating: 'bg-amber-400',
  Blocked: 'bg-cyan-400',
  Resolved: 'bg-emerald-400',
};

export default function AlertsTable({ alerts, searchQuery = '' }) {
  const [selectedSeverity, setSelectedSeverity] = useState('All');
  const [expandedId, setExpandedId] = useState(null);

  const filteredAlerts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return alerts.filter((alert) => {
      const matchesSeverity =
        selectedSeverity === 'All' || alert.severity === selectedSeverity;
      if (!matchesSeverity) return false;
      if (!query) return true;
      return (
        alert.title.toLowerCase().includes(query) ||
        alert.id.toLowerCase().includes(query) ||
        alert.category.toLowerCase().includes(query) ||
        alert.source.toLowerCase().includes(query) ||
        alert.status.toLowerCase().includes(query)
      );
    });
  }, [alerts, selectedSeverity, searchQuery]);

  function toggleRow(id) {
    setExpandedId((prev) => (prev === id ? null : id));
  }

  return (
    <section
      aria-labelledby="recent-alerts-heading"
      className="overflow-hidden rounded-2xl border border-navy-700/80 bg-navy-900/85 shadow-lg shadow-black/20"
    >
      {/* Header & filter controls */}
      <div className="flex flex-col gap-4 border-b border-navy-700/70 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-500/12 text-rose-400 ring-1 ring-rose-500/25">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            </div>
            <h2
              id="recent-alerts-heading"
              className="text-base font-semibold tracking-tight text-white"
            >
              Recent Security Alerts
            </h2>
            <DemoBadge label="Sample Data" tone="amber" />
          </div>
          <p className="text-xs text-slate-400">
            Example alert entries for UI preview &mdash; click any row to inspect placeholder details.
          </p>
        </div>

        <div
          role="group"
          aria-label="Filter sample alerts by severity"
          className="flex flex-wrap items-center gap-1.5"
        >
          {SEVERITY_FILTERS.map((severity) => {
            const active = selectedSeverity === severity;
            return (
              <button
                key={severity}
                type="button"
                onClick={() => setSelectedSeverity(severity)}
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
      </div>

      {/* Empty state */}
      {filteredAlerts.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-200">
            No sample alerts match your current filter.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Try clearing the search field or switching the severity filter back to All.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop / tablet table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-navy-700/70 bg-navy-950/50 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <th className="px-6 py-3.5">Alert</th>
                  <th className="px-4 py-3.5">Severity</th>
                  <th className="px-4 py-3.5">Category</th>
                  <th className="px-4 py-3.5">Source (Demo)</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-700/50">
                {filteredAlerts.map((alert) => {
                  const isExpanded = expandedId === alert.id;
                  return (
                    <Fragment key={alert.id}>
                      <tr
                        onClick={() => toggleRow(alert.id)}
                        className="cursor-pointer transition-colors hover:bg-navy-850/70"
                      >
                        <td className="px-6 py-4">
                          <div className="flex items-start gap-2.5">
                            <span className="mt-0.5 text-slate-500">
                              {isExpanded ? (
                                <ChevronUp className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="h-4 w-4" aria-hidden="true" />
                              )}
                            </span>
                            <div>
                              <p className="font-medium text-slate-100">{alert.title}</p>
                              <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                                {alert.id}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${SEVERITY_STYLES[alert.severity] || SEVERITY_STYLES.Low}`}
                          >
                            {alert.severity}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-slate-300">{alert.category}</td>
                        <td className="px-4 py-4 font-mono text-xs text-slate-400">
                          {alert.source}
                        </td>
                        <td className="px-4 py-4">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200">
                            <span
                              className={`h-2 w-2 rounded-full ${STATUS_DOT[alert.status] || 'bg-slate-400'}`}
                              aria-hidden="true"
                            />
                            {alert.status}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-6 py-4 text-right text-xs text-slate-400">
                          {alert.timestampLabel}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-navy-950/60">
                          <td colSpan={6} className="px-12 py-4">
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                              <p className="max-w-3xl text-xs leading-relaxed text-slate-300">
                                <span className="font-semibold text-cyan-300">
                                  Sample Detail:{' '}
                                </span>
                                {alert.description}
                              </p>
                              <DemoBadge label="No live action connected" tone="slate" />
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
            {filteredAlerts.map((alert) => {
              const isExpanded = expandedId === alert.id;
              return (
                <article key={alert.id} className="p-4">
                  <button
                    type="button"
                    onClick={() => toggleRow(alert.id)}
                    className="w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-lg"
                    aria-expanded={isExpanded}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${SEVERITY_STYLES[alert.severity] || SEVERITY_STYLES.Low}`}
                      >
                        {alert.severity}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {alert.timestampLabel}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-medium text-slate-100">
                      {alert.title}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                      <span className="font-mono text-[11px] text-slate-500">
                        {alert.id}
                      </span>
                      <span>{alert.category}</span>
                      <span className="inline-flex items-center gap-1 text-slate-300">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[alert.status] || 'bg-slate-400'}`}
                          aria-hidden="true"
                        />
                        {alert.status}
                      </span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="mt-3 rounded-xl border border-navy-700/60 bg-navy-950/70 p-3 text-xs leading-relaxed text-slate-300">
                      <p className="font-mono text-[11px] text-slate-400">
                        Source: {alert.source}
                      </p>
                      <p className="mt-1.5">{alert.description}</p>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
