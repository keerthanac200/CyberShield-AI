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
  critical: 'border-[#E6C2C2] bg-[#FAEDED] text-[#872B2B]',
  high: 'border-[#EED0D0] bg-[#FDF2F2] text-[#9B3B3B]',
  medium: 'border-[#EBD9AE] bg-[#FDF8EC] text-[#826016]',
  low: 'border-[#CBE3D7] bg-[#F0F7F4] text-[#246348]',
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
        <div className="cs-card flex flex-col justify-between gap-4 border-l-[3px] border-l-[#2E5E96] p-5 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold tracking-[0.05em] text-[#2E5E96] uppercase">
              National Cybercrime Helpline (India)
            </p>
            <p className="font-mono text-[30px] font-semibold leading-none tracking-tight text-[#1E2430]">
              1930
            </p>
            <p className="text-xs leading-relaxed text-[#64748B]">
              Call immediately for financial, UPI, or banking fraud to help freeze disputed transfers.
            </p>
          </div>
          <a href="tel:1930" className="cs-btn-primary h-9.5 shrink-0 px-4 text-[13px]">
            <PhoneCall className="h-4 w-4" aria-hidden="true" />
            <span>Call 1930</span>
          </a>
        </div>

        <div className="cs-card flex flex-col justify-between gap-4 border-l-[3px] border-l-[#3F8F6B] p-5 sm:flex-row sm:items-center">
          <div className="min-w-0 space-y-1">
            <p className="text-[11px] font-semibold tracking-[0.05em] text-[#246348] uppercase">
              Official Reporting Portal
            </p>
            <p className="truncate font-mono text-[17px] font-semibold text-[#1E2430]">
              cybercrime.gov.in
            </p>
            <p className="text-xs leading-relaxed text-[#64748B]">
              File a formal complaint with the Ministry of Home Affairs National Cyber Crime Portal.
            </p>
          </div>
          <a
            href="https://cybercrime.gov.in/"
            target="_blank"
            rel="noopener noreferrer"
            className="cs-btn-secondary h-9.5 shrink-0 px-4 text-[13px]"
          >
            <span>Open Portal</span>
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </section>

      {/* Clean underline tabs */}
      <div
        role="tablist"
        aria-label="Emergency assistance workflows"
        className="flex gap-6 border-b border-[#E5E9F0]"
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
              className={`-mb-px inline-flex items-center gap-2 border-b-2 pb-3 text-[13.5px] font-medium transition-colors focus:outline-none focus-visible:text-[#2E5E96] ${
                active
                  ? 'border-[#2E5E96] text-[#2E5E96]'
                  : 'border-transparent text-[#64748B] hover:text-[#1E2430]'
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
          <aside className="lg:col-span-4">
            <div className="cs-card overflow-hidden">
              <div className="border-b border-[#E5E9F0] bg-[#F3F5F8] px-4 py-2.5">
                <p className="text-[11px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                  Select Incident Category
                </p>
              </div>
              <div
                role="group"
                aria-label="Emergency categories"
                className="divide-y divide-[#EDF0F5]"
              >
                {EMERGENCY_CATEGORIES.map((category) => {
                  const active = selectedCategory === category.value;
                  return (
                    <button
                      key={category.value}
                      type="button"
                      onClick={() => setSelectedCategory(category.value)}
                      aria-pressed={active}
                      className={`block w-full px-4 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2E5E96]/30 ${
                        active
                          ? 'border-l-[3px] border-l-[#2E5E96] bg-[#EDF4FB]'
                          : 'hover:bg-[#F8F9FB]'
                      }`}
                    >
                      <p
                        className={`text-[13px] font-semibold ${
                          active ? 'text-[#2E5E96]' : 'text-[#1E2430]'
                        }`}
                      >
                        {category.label}
                      </p>
                      <p className="mt-0.5 text-xs leading-snug text-[#64748B]">
                        {category.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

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
                className="cs-card cs-pastel-rise space-y-5 p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EDF0F5] pb-4">
                  <div>
                    <p className="text-[11px] font-semibold tracking-[0.05em] text-[#2E5E96] uppercase">
                      Incident Response Steps
                    </p>
                    <h3 className="mt-1 text-lg font-semibold tracking-[-0.01em] text-[#1E2430]">
                      {guidance.title}
                    </h3>
                  </div>

                  {guidance.severity && (
                    <span
                      className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-medium capitalize ${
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
                    <div className="space-y-3 rounded-lg border border-[#E6C2C2] bg-[#FAEDED]/60 p-4">
                      <h4 className="flex items-center gap-2 text-xs font-semibold tracking-[0.04em] text-[#872B2B] uppercase">
                        <AlertOctagon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Do This First</span>
                      </h4>
                      <ol className="space-y-2.5">
                        {guidance.immediate_actions.map((step, idx) => (
                          <li
                            key={`${step}-${idx}`}
                            className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[#334155]"
                          >
                            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[#E6C2C2] bg-white font-mono text-[11px] font-semibold text-[#872B2B]">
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
                    <div className="space-y-3 rounded-lg border border-[#D2E2F2] bg-[#EDF4FB]/60 p-4">
                      <h4 className="flex items-center gap-2 text-xs font-semibold tracking-[0.04em] text-[#2E5E96] uppercase">
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Recommended Next Steps</span>
                      </h4>
                      <ul className="space-y-2">
                        {guidance.recommended_actions.map((step, idx) => (
                          <li
                            key={`${step}-${idx}`}
                            className="flex items-start gap-2 text-[13px] leading-relaxed text-[#334155]"
                          >
                            <span
                              className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2E5E96]"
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
                  <div className="flex items-start gap-2 rounded-lg border border-[#E5E9F0] bg-[#F3F5F8] px-3.5 py-2.5 text-xs leading-relaxed text-[#475569]">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2E5E96]" aria-hidden="true" />
                    <div>
                      <span className="font-semibold text-[#1E2430]">Disclaimer: </span>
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
