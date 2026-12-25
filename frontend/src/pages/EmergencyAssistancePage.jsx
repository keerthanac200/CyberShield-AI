import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  Info,
  LifeBuoy,
  MousePointerClick,
  PhoneCall,
} from 'lucide-react';
import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import SectionCard from '../components/SectionCard.jsx';
import StatePanel from '../components/StatePanel.jsx';
import OfficialResourcesList from '../components/OfficialResourcesList.jsx';
import WhatIfClickedPanel from '../components/WhatIfClickedPanel.jsx';
import BackendStatusBadge from '../components/BackendStatusBadge.jsx';
import { EMERGENCY_CATEGORIES } from '../services/apiConstants.js';
import { getEmergencyGuidance } from '../services/cybershieldApi.js';

const SEVERITY_BADGE_STYLES = {
  critical: 'border-rose-500/40 bg-rose-500/15 text-rose-200',
  high: 'border-orange-500/40 bg-orange-500/15 text-orange-200',
  medium: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
  low: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200',
};

const TABS = [
  { id: 'guidance', label: 'Emergency Guidance', icon: PhoneCall },
  { id: 'what-if', label: 'What If I Already Clicked?', icon: MousePointerClick },
];

export default function EmergencyAssistancePage() {
  const [activeTab, setActiveTab] = useState('guidance');
  const [selectedCategory, setSelectedCategory] = useState(
    EMERGENCY_CATEGORIES[0].value
  );
  const [guidance, setGuidance] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  const fetchGuidance = useCallback(async (category) => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    setGuidance(null);

    try {
      const response = await getEmergencyGuidance(category, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setGuidance(response);
    } catch (err) {
      if (controller.signal.aborted || err?.code === 'aborted') return;
      setError(err?.message || 'Unable to load emergency guidance right now.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchGuidance(selectedCategory);
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, [selectedCategory, fetchGuidance]);

  return (
    <div className="space-y-6">
      <PageHeaderBanner
        icon={LifeBuoy}
        title="Emergency Assistance"
        description="Get verified official Indian cybercrime reporting resources (1930 & cybercrime.gov.in) and prioritized incident response steps directly from the CyberShield AI backend."
        badges={[
          { label: 'Live API Connected', tone: 'cyan' },
          { label: 'Verified Official Guidance', tone: 'blue' },
        ]}
        actions={<BackendStatusBadge showRetry />}
      />

      {/* Mode tabs */}
      <SectionCard>
        <div
          role="tablist"
          aria-label="Emergency assistance workflows"
          className="flex flex-wrap gap-2 border-b border-navy-700/70 pb-4"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  active
                    ? 'border-cyan-500/50 bg-gradient-to-r from-blue-600/25 via-cyan-500/15 to-transparent text-white'
                    : 'border-navy-700/80 bg-navy-950/60 text-slate-400 hover:border-navy-600 hover:text-slate-100'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${active ? 'text-cyan-400' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-5">
          {activeTab === 'guidance' ? (
            <div className="space-y-6">
              {/* Category selector grid */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Select Incident Category
                </p>
                <div
                  role="group"
                  aria-label="Emergency categories"
                  className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
                >
                  {EMERGENCY_CATEGORIES.map((category) => {
                    const active = selectedCategory === category.value;
                    return (
                      <button
                        key={category.value}
                        type="button"
                        onClick={() => setSelectedCategory(category.value)}
                        aria-pressed={active}
                        className={`rounded-xl border p-3.5 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                          active
                            ? 'border-cyan-500/60 bg-gradient-to-br from-blue-600/20 via-cyan-500/12 to-transparent text-white shadow-inner shadow-cyan-500/10'
                            : 'border-navy-700/80 bg-navy-950/60 text-slate-300 hover:border-navy-600 hover:bg-navy-850/70'
                        }`}
                      >
                        <p className="text-xs font-semibold text-white">
                          {category.label}
                        </p>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                          {category.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Loading / Error / Result */}
              {isLoading && (
                <StatePanel
                  variant="loading"
                  title="Loading category emergency guidance..."
                  description="Fetching verified official actions and contacts from CyberShield AI."
                  skeletonCount={4}
                />
              )}

              {!isLoading && error && (
                <StatePanel
                  variant="error"
                  title="Failed to load emergency guidance"
                  description={error}
                  actionLabel="Retry"
                  onAction={() => fetchGuidance(selectedCategory)}
                />
              )}

              {!isLoading && !error && guidance && (
                <section
                  aria-live="polite"
                  className="space-y-5 rounded-2xl border border-navy-700/80 bg-navy-950/75 p-5 shadow-lg shadow-black/20 sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-navy-700/70 pb-4">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400">
                        Category Guidance
                      </p>
                      <h3 className="mt-1 text-lg font-bold tracking-tight text-white">
                        {guidance.title}
                      </h3>
                    </div>

                    {guidance.severity && (
                      <span
                        className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold capitalize ${
                          SEVERITY_BADGE_STYLES[guidance.severity] ||
                          SEVERITY_BADGE_STYLES.medium
                        }`}
                      >
                        Severity: {guidance.severity}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    {Array.isArray(guidance.immediate_actions) &&
                      guidance.immediate_actions.length > 0 && (
                        <div className="space-y-3 rounded-xl border border-rose-500/35 bg-navy-900/75 p-4">
                          <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-300">
                            <AlertOctagon
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Immediate Actions</span>
                          </h4>
                          <ul className="space-y-2">
                            {guidance.immediate_actions.map((step, idx) => (
                              <li
                                key={`${step}-${idx}`}
                                className="flex items-start gap-2 text-xs leading-relaxed text-slate-200"
                              >
                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
                                <span>{step}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                    {Array.isArray(guidance.recommended_actions) &&
                      guidance.recommended_actions.length > 0 && (
                        <div className="space-y-3 rounded-xl border border-cyan-500/30 bg-navy-900/75 p-4">
                          <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                            <CheckCircle2
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Recommended Next Steps</span>
                          </h4>
                          <ul className="space-y-2">
                            {guidance.recommended_actions.map((step, idx) => (
                              <li
                                key={`${step}-${idx}`}
                                className="flex items-start gap-2 text-xs leading-relaxed text-slate-200"
                              >
                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" />
                                <span>{step}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                  </div>

                  <OfficialResourcesList
                    resources={guidance.official_contacts}
                    heading="Verified Helplines"
                    emptyText="No dedicated helpline is listed for this category. Use the official reporting portal below."
                  />

                  <OfficialResourcesList
                    resources={guidance.official_resources}
                    heading="Verified Reporting Portals"
                  />

                  {guidance.disclaimer && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-cyan-500/20 bg-navy-900/80 px-4 py-3 text-xs leading-relaxed text-slate-300">
                      <Info
                        className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400"
                        aria-hidden="true"
                      />
                      <div>
                        <span className="font-semibold text-cyan-200">Disclaimer: </span>
                        <span>{guidance.disclaimer}</span>
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>
          ) : (
            <WhatIfClickedPanel />
          )}
        </div>
      </SectionCard>
    </div>
  );
}
