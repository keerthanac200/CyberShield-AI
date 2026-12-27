import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import DemoBadge from './DemoBadge.jsx';

const SEVERITY_FILTERS = ['All', 'Critical', 'High', 'Medium', 'Low'];

const SEVERITY_STYLES = {
  Critical: 'border-[#EFCACA] bg-[#FDF2F2] text-[#A62626]',
  High: 'border-[#F2D2B8] bg-[#FEF5EE] text-[#A84A1A]',
  Medium: 'border-[#EAD9AE] bg-[#FCF8EC] text-[#8C6214]',
  Low: 'border-[#C9D8E8] bg-[#EEF3F9] text-[#315E91]',
};

const STATUS_DOT = {
  Open: 'bg-[#C53030]',
  Investigating: 'bg-[#C28B20]',
  Blocked: 'bg-[#315E91]',
  Resolved: 'bg-[#2A855C]',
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
      className="cs-card overflow-hidden"
    >
      {/* Header & filter controls */}
      <div className="flex flex-col gap-3 border-b border-[#E6E5DF] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="recent-alerts-heading"
              className="text-[14.5px] font-semibold tracking-[-0.01em] text-[#202938]"
            >
              Recent Activity &amp; Alerts
            </h2>
            <DemoBadge label="Sample Data" tone="amber" />
          </div>
          <p className="mt-0.5 text-xs text-[#697586]">
            Select a row to view placeholder alert details.
          </p>
        </div>

        <div
          role="group"
          aria-label="Filter sample alerts by severity"
          className="flex flex-wrap items-center gap-1"
        >
          {SEVERITY_FILTERS.map((severity) => {
            const active = selectedSeverity === severity;
            return (
              <button
                key={severity}
                type="button"
                onClick={() => setSelectedSeverity(severity)}
                aria-pressed={active}
                className={`rounded-md border px-2.5 py-1 text-[11.5px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40 ${
                  active
                    ? 'border-[#C9D8E8] bg-[#EEF3F9] text-[#315E91]'
                    : 'border-transparent text-[#697586] hover:bg-[#F3F1EB] hover:text-[#202938]'
                }`}
              >
                {severity}
              </button>
            );
          })}
        </div>
      </div>

      {filteredAlerts.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <p className="text-sm font-medium text-[#202938]">
            No sample alerts match your current filter.
          </p>
          <p className="mt-1 text-xs text-[#697586]">
            Try clearing the search field or switching severity back to All.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop / tablet table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E6E5DF] bg-[#F3F1EB]/75 text-[11px] font-semibold tracking-wide text-[#697586] uppercase">
                  <th className="px-5 py-2.5">Alert</th>
                  <th className="px-4 py-2.5">Severity</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5">Source (Demo)</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEEDE8]">
                {filteredAlerts.map((alert) => {
                  const isExpanded = expandedId === alert.id;
                  return (
                    <Fragment key={alert.id}>
                      <tr
                        onClick={() => toggleRow(alert.id)}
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
                              <p className="font-medium text-[#202938]">{alert.title}</p>
                              <p className="mt-0.5 font-mono text-[11px] text-[#8892A2]">
                                {alert.id}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-[4px] border px-2 py-0.5 text-[11px] font-medium ${SEVERITY_STYLES[alert.severity] || SEVERITY_STYLES.Low}`}
                          >
                            {alert.severity}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[#4B5565]">{alert.category}</td>
                        <td className="px-4 py-3 font-mono text-[11.5px] text-[#697586]">
                          {alert.source}
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#202938]">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[alert.status] || 'bg-[#8892A2]'}`}
                              aria-hidden="true"
                            />
                            {alert.status}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right text-xs text-[#697586]">
                          {alert.timestampLabel}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-[#F8F7F3]">
                          <td colSpan={6} className="border-t border-[#EEEDE8] px-11 py-3.5">
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                              <p className="max-w-3xl text-xs leading-relaxed text-[#4B5565]">
                                <span className="font-semibold text-[#202938]">
                                  Placeholder note:{' '}
                                </span>
                                {alert.description}
                              </p>
                              <DemoBadge label="No live action" tone="slate" />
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
            {filteredAlerts.map((alert) => {
              const isExpanded = expandedId === alert.id;
              return (
                <article key={alert.id} className="px-4 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleRow(alert.id)}
                    className="w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40 rounded-md"
                    aria-expanded={isExpanded}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded-[4px] border px-1.5 py-0.5 text-[11px] font-medium ${SEVERITY_STYLES[alert.severity] || SEVERITY_STYLES.Low}`}
                      >
                        {alert.severity}
                      </span>
                      <span className="text-[11px] text-[#697586]">
                        {alert.timestampLabel}
                      </span>
                    </div>
                    <p className="mt-2 text-[13.5px] font-medium text-[#202938]">
                      {alert.title}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#697586]">
                      <span className="font-mono text-[11px] text-[#8892A2]">
                        {alert.id}
                      </span>
                      <span>{alert.category}</span>
                      <span className="inline-flex items-center gap-1 text-[#202938]">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[alert.status] || 'bg-[#8892A2]'}`}
                          aria-hidden="true"
                        />
                        {alert.status}
                      </span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="mt-3 rounded-md border border-[#E6E5DF] bg-[#F8F7F3] p-3 text-xs leading-relaxed text-[#4B5565]">
                      <p className="font-mono text-[11px] text-[#697586]">
                        Source: {alert.source}
                      </p>
                      <p className="mt-1">{alert.description}</p>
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
