import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  ExternalLink,
  Info,
  LifeBuoy,
  MousePointerClick,
  PhoneCall,
} from 'lucide-react';
import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import StatePanel from '../components/StatePanel.jsx';
import OfficialResourcesList from '../components/OfficialResourcesList.jsx';
import WhatIfClickedPanel from '../components/WhatIfClickedPanel.jsx';
import BackendStatusBadge from '../components/BackendStatusBadge.jsx';
import { EMERGENCY_CATEGORIES } from '../services/apiConstants.js';
import { getEmergencyGuidance } from '../services/cybershieldApi.js';

const SEVERITY_BADGE_STYLES = {
  critical: 'border-[#EFCACA] bg-[#FDF2F2] text-[#A62626]',
  high: 'border-[#F2D2B8] bg-[#FEF5EE] text-[#A84A1A]',
  medium: 'border-[#EAD9AE] bg-[#FCF8EC] text-[#8C6214]',
  low: 'border-[#C9D8E8] bg-[#EEF3F9] text-[#315E91]',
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
        description="If you suspect fraud or unauthorized access, stay calm and act promptly using the official channels and step-by-step instructions below."
        badges={[{ label: 'Verified Official Guidance', tone: 'blue' }]}
        actions={<BackendStatusBadge showRetry />}
      />

      {/* Always-visible official emergency contact strip */}
      <section
        aria-label="Official cybercrime helpline and portal"
        className="grid grid-cols-1 gap-4 md:grid-cols-2"
      >
        <div className="cs-card flex flex-col justify-between gap-4 border-l-[3px] border-l-[#315E91] p-5 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold tracking-wide text-[#315E91] uppercase">
              National Cybercrime Helpline (India)
            </p>
            <p className="font-mono text-[30px] font-semibold leading-none tracking-tight text-[#202938]">
              1930
            </p>
            <p className="text-xs leading-relaxed text-[#697586]">
              Call immediately for financial, UPI, or banking fraud to help freeze disputed transfers.
            </p>
          </div>
          <a
            href="tel:1930"
            className="cs-btn-primary h-10 shrink-0 px-4 text-[13.5px]"
          >
            <PhoneCall className="h-4 w-4" aria-hidden="true" />
            <span>Call 1930</span>
          </a>
        </div>

        <div className="cs-card flex flex-col justify-between gap-4 border-l-[3px] border-l-[#2A855C] p-5 sm:flex-row sm:items-center">
          <div className="min-w-0 space-y-1">
            <p className="text-[11px] font-semibold tracking-wide text-[#1D6B48] uppercase">
              Official Reporting Portal
            </p>
            <p className="truncate font-mono text-[17px] font-semibold text-[#202938]">
              cybercrime.gov.in
            </p>
            <p className="text-xs leading-relaxed text-[#697586]">
              File a formal complaint with the Ministry of Home Affairs National Cyber Crime Portal.
            </p>
          </div>
          <a
            href="https://cybercrime.gov.in/"
            target="_blank"
            rel="noopener noreferrer"
            className="cs-btn-secondary h-10 shrink-0 px-4 text-[13px]"
          >
            <span>Open Portal</span>
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </section>

      {/* Clean underline mode tabs */}
      <div
        role="tablist"
        aria-label="Emergency assistance workflows"
        className="flex gap-6 border-b border-[#E6E5DF]"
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
              className={`-mb-px inline-flex items-center gap-2 border-b-2 pb-3 text-[13.5px] font-medium transition-colors focus:outline-none focus-visible:text-[#315E91] ${
                active
                  ? 'border-[#315E91] text-[#315E91]'
                  : 'border-transparent text-[#697586] hover:text-[#202938]'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab content */}
      {activeTab === 'guidance' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Calm category rail */}
          <aside className="lg:col-span-4">
            <div className="cs-card overflow-hidden">
              <div className="border-b border-[#EEEDE8] bg-[#F3F1EB]/70 px-4 py-2.5">
                <p className="text-[11px] font-semibold tracking-wide text-[#697586] uppercase">
                  Select Incident Category
                </p>
              </div>
              <div
                role="group"
                aria-label="Emergency categories"
                className="divide-y divide-[#EEEDE8]"
              >
                {EMERGENCY_CATEGORIES.map((category) => {
                  const active = selectedCategory === category.value;
                  return (
                    <button
                      key={category.value}
                      type="button"
                      onClick={() => setSelectedCategory(category.value)}
                      aria-pressed={active}
                      className={`block w-full px-4 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#315E91]/40 ${
                        active
                          ? 'border-l-[3px] border-l-[#315E91] bg-[#EEF3F9]'
                          : 'hover:bg-[#F8F7F3]'
                      }`}
                    >
                      <p
                        className={`text-[13px] font-semibold ${
                          active ? 'text-[#315E91]' : 'text-[#202938]'
                        }`}
                      >
                        {category.label}
                      </p>
                      <p className="mt-0.5 text-xs leading-snug text-[#697586]">
                        {category.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

          {/* Structured guidance sheet */}
          <div className="lg:col-span-8">
            {isLoading && (
              <StatePanel
                variant="loading"
                title="Loading official emergency guidance..."
                description="Retrieving verified response steps and contacts from CyberShield AI."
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
                className="cs-card space-y-5 p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEEDE8] pb-4">
                  <div>
                    <p className="text-[11px] font-semibold tracking-wide text-[#315E91] uppercase">
                      Incident Response Steps
                    </p>
                    <h3 className="mt-1 text-lg font-semibold tracking-[-0.01em] text-[#202938]">
                      {guidance.title}
                    </h3>
                  </div>

                  {guidance.severity && (
                    <span
                      className={`inline-flex items-center rounded-[4px] border px-2 py-0.5 text-xs font-medium capitalize ${
                        SEVERITY_BADGE_STYLES[guidance.severity] ||
                        SEVERITY_BADGE_STYLES.medium
                      }`}
                    >
                      Severity: {guidance.severity}
                    </span>
                  )}
                </div>

                {Array.isArray(guidance.immediate_actions) &&
                  guidance.immediate_actions.length > 0 && (
                    <div className="space-y-3 rounded-md border border-[#EFCACA] bg-[#FDF2F2]/60 p-4">
                      <h4 className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[#A62626] uppercase">
                        <AlertOctagon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Do This First</span>
                      </h4>
                      <ol className="space-y-2.5">
                        {guidance.immediate_actions.map((step, idx) => (
                          <li
                            key={`${step}-${idx}`}
                            className="flex items-start gap-2.5 text-[13.5px] leading-relaxed text-[#202938]"
                          >
                            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] bg-[#EFCACA]/55 font-mono text-[11px] font-semibold text-[#A62626]">
                              {idx + 1}
                            </span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                {Array.isArray(guidance.recommended_actions) &&
                  guidance.recommended_actions.length > 0 && (
                    <div className="space-y-3 rounded-md border border-[#C9D8E8] bg-[#EEF3F9]/55 p-4">
                      <h4 className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[#315E91] uppercase">
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Recommended Next Steps</span>
                      </h4>
                      <ul className="space-y-2">
                        {guidance.recommended_actions.map((step, idx) => (
                          <li
                            key={`${step}-${idx}`}
                            className="flex items-start gap-2 text-[13.5px] leading-relaxed text-[#202938]"
                          >
                            <span
                              className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#315E91]"
                              aria-hidden="true"
                            />
                            <span>{step}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                <OfficialResourcesList
                  resources={guidance.official_contacts}
                  heading="Verified Helplines"
                  emptyText="No dedicated helpline is listed for this category. Use the official reporting portal below or call 1930 for financial fraud."
                />

                <OfficialResourcesList
                  resources={guidance.official_resources}
                  heading="Verified Reporting Portals"
                />

                {guidance.disclaimer && (
                  <div className="flex items-start gap-2 rounded-md border border-[#E6E5DF] bg-[#F3F1EB]/70 px-3.5 py-2.5 text-xs leading-relaxed text-[#4B5565]">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#315E91]" aria-hidden="true" />
                    <div>
                      <span className="font-semibold text-[#202938]">Disclaimer: </span>
                      <span>{guidance.disclaimer}</span>
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      ) : (
        <WhatIfClickedPanel />
      )}
    </div>
  );
}
