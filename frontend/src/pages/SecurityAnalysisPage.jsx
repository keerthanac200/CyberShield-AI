import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  ImageUp,
  Info,
  Layers,
  MessageSquareWarning,
  ScanSearch,
} from 'lucide-react';
import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import ViewStateToggle from '../components/ViewStateToggle.jsx';
import StatePanel from '../components/StatePanel.jsx';
import SectionCard from '../components/SectionCard.jsx';
import ThreatBreakdownCard from '../components/ThreatBreakdownCard.jsx';
import DemoBadge from '../components/DemoBadge.jsx';
import BackendStatusBadge from '../components/BackendStatusBadge.jsx';
import MessageAnalyzerPanel from '../components/MessageAnalyzerPanel.jsx';
import ScreenshotAnalyzerPanel from '../components/ScreenshotAnalyzerPanel.jsx';
import { THREAT_CATEGORIES } from '../data/dashboardData.js';
import { ANALYSIS_EXPLAINERS, SECURITY_DOMAINS } from '../data/pagesData.js';

const EXPLAINER_ICONS = {
  Layers,
  Cpu,
  ClipboardCheck,
};

const DOMAIN_STATUS_STYLES = {
  Strong: 'border-[#CBE3D7] bg-[#F0F7F4] text-[#246348]',
  Attention: 'border-[#EBD9AE] bg-[#FDF8EC] text-[#826016]',
  'Review Needed': 'border-[#EED0D0] bg-[#FDF2F2] text-[#9B3B3B]',
};

export default function SecurityAnalysisPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [viewState, setViewState] = useState('ready');
  const [selectedDomainId, setSelectedDomainId] = useState(SECURITY_DOMAINS[0].id);
  const [prefilledMessage, setPrefilledMessage] = useState('');

  const rawTab = searchParams.get('tab');
  const analyzerTab = rawTab === 'screenshot' ? 'screenshot' : 'message';

  function handleTabChange(nextTab) {
    setSearchParams({ tab: nextTab }, { replace: true });
  }

  function handleSwitchToMessageAnalyzer(extractedText = '') {
    setPrefilledMessage(extractedText || '');
    handleTabChange('message');
  }

  const selectedDomain =
    SECURITY_DOMAINS.find((domain) => domain.id === selectedDomainId) ||
    SECURITY_DOMAINS[0];

  const averageScore = Math.round(
    SECURITY_DOMAINS.reduce((sum, domain) => sum + domain.score, 0) /
      SECURITY_DOMAINS.length
  );

  return (
    <div className="space-y-7">
      <PageHeaderBanner
        icon={ScanSearch}
        title="Security Analysis"
        description="Evaluate suspicious messages or upload screenshots for OCR and scam analysis using the live CyberShield AI backend."
        badges={[{ label: 'Live API Connected', tone: 'green' }]}
        actions={<BackendStatusBadge showRetry />}
      />

      {/* Live Analyzer Workbench */}
      <section aria-label="Live scam analyzer workbench" className="space-y-4">
        <div
          role="tablist"
          aria-label="Choose analyzer mode"
          className="flex gap-6 border-b border-[#E5E9F0]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={analyzerTab === 'message'}
            onClick={() => handleTabChange('message')}
            className={`-mb-px inline-flex items-center gap-2 border-b-2 pb-3 text-[13.5px] font-medium transition-colors focus:outline-none focus-visible:text-[#2E5E96] ${
              analyzerTab === 'message'
                ? 'border-[#2E5E96] text-[#2E5E96]'
                : 'border-transparent text-[#64748B] hover:text-[#1E2430]'
            }`}
          >
            <MessageSquareWarning className="h-4 w-4" aria-hidden="true" />
            <span>Message Analyzer</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={analyzerTab === 'screenshot'}
            onClick={() => handleTabChange('screenshot')}
            className={`-mb-px inline-flex items-center gap-2 border-b-2 pb-3 text-[13.5px] font-medium transition-colors focus:outline-none focus-visible:text-[#2E5E96] ${
              analyzerTab === 'screenshot'
                ? 'border-[#2E5E96] text-[#2E5E96]'
                : 'border-transparent text-[#64748B] hover:text-[#1E2430]'
            }`}
          >
            <ImageUp className="h-4 w-4" aria-hidden="true" />
            <span>Screenshot Scanner</span>
          </button>
        </div>

        {analyzerTab === 'message' ? (
          <MessageAnalyzerPanel initialMessage={prefilledMessage} />
        ) : (
          <ScreenshotAnalyzerPanel
            onSwitchToMessageAnalyzer={handleSwitchToMessageAnalyzer}
          />
        )}
      </section>

      {/* Illustrative Posture Reference Section */}
      <section aria-labelledby="demo-posture-heading" className="space-y-4 border-t border-[#E5E9F0] pt-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3
                id="demo-posture-heading"
                className="text-[15px] font-semibold tracking-[-0.01em] text-[#1E2430]"
              >
                Illustrative Posture Domains
              </h3>
              <DemoBadge label="Static Reference Preview" tone="slate" />
            </div>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Sample domain hygiene checks and conceptual workflow &mdash; not live telemetry.
            </p>
          </div>
          <ViewStateToggle value={viewState} onChange={setViewState} />
        </div>

        {viewState === 'loading' ? (
          <StatePanel
            variant="loading"
            isPreviewState
            title="Security analysis skeleton preview"
            description="Demonstrating the loading state for future posture computations."
            skeletonCount={4}
          />
        ) : viewState === 'error' ? (
          <StatePanel
            variant="error"
            isPreviewState
            title="Simulated analysis service error"
            description="Shows how an interrupted posture-scoring request is presented. Live analyzers above remain active."
            actionLabel="Return to sample analysis"
            onAction={() => setViewState('ready')}
          />
        ) : viewState === 'empty' ? (
          <StatePanel
            variant="empty"
            isPreviewState
            title="No analysis snapshots available"
            description="Preview of the empty state before an environment completes its first baseline assessment."
            actionLabel="Show sample analysis"
            onAction={() => setViewState('ready')}
          />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
              <div className="cs-card overflow-hidden xl:col-span-2">
                <div className="grid grid-cols-1 md:grid-cols-5">
                  <div
                    role="tablist"
                    aria-label="Sample security posture domains"
                    className="divide-y divide-[#EDF0F5] border-b border-[#E5E9F0] bg-[#F8F9FB] md:col-span-2 md:border-b-0 md:border-r"
                  >
                    {SECURITY_DOMAINS.map((domain) => {
                      const isSelected = domain.id === selectedDomain.id;
                      return (
                        <button
                          key={domain.id}
                          type="button"
                          role="tab"
                          aria-selected={isSelected}
                          onClick={() => setSelectedDomainId(domain.id)}
                          className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2E5E96]/30 ${
                            isSelected
                              ? 'border-l-[2.5px] border-l-[#2E5E96] bg-[#EDF4FB]'
                              : 'hover:bg-[#F3F5F8]'
                          }`}
                        >
                          <div className="min-w-0">
                            <p
                              className={`truncate text-[13px] font-semibold ${
                                isSelected ? 'text-[#2E5E96]' : 'text-[#1E2430]'
                              }`}
                            >
                              {domain.name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
                              {domain.findingsCount} sample{' '}
                              {domain.findingsCount === 1 ? 'finding' : 'findings'}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-sm font-semibold text-[#1E2430] tabular-nums">
                            {domain.score}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div
                    role="tabpanel"
                    aria-label={`${selectedDomain.name} details`}
                    className="space-y-4 p-5 md:col-span-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h4 className="text-[14.5px] font-semibold text-[#1E2430]">
                          {selectedDomain.name}
                        </h4>
                        <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                          {selectedDomain.summary}
                        </p>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${DOMAIN_STATUS_STYLES[selectedDomain.status] || DOMAIN_STATUS_STYLES.Strong}`}
                      >
                        {selectedDomain.status}
                      </span>
                    </div>

                    <div className="divide-y divide-[#EDF0F5] overflow-hidden rounded-lg border border-[#E5E9F0]">
                      {selectedDomain.checks.map((check) => (
                        <div
                          key={check.label}
                          className="flex items-center justify-between gap-3 bg-white px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-2 text-[#1E2430]">
                            {check.ok ? (
                              <CheckCircle2
                                className="h-3.5 w-3.5 shrink-0 text-[#3F8F6B]"
                                aria-hidden="true"
                              />
                            ) : (
                              <AlertCircle
                                className="h-3.5 w-3.5 shrink-0 text-[#C29638]"
                                aria-hidden="true"
                              />
                            )}
                            <span>{check.label}</span>
                          </div>
                          <span className="shrink-0 font-mono text-[11px] text-[#64748B]">
                            {check.value}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-start gap-2 rounded-lg border border-[#D2E2F2] bg-[#EDF4FB]/70 px-3.5 py-2.5 text-xs leading-relaxed text-[#334155]">
                      <Info
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2E5E96]"
                        aria-hidden="true"
                      />
                      <span>
                        <strong className="font-semibold">Example Guidance: </strong>
                        {selectedDomain.guidance}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-5 xl:col-span-1">
                <SectionCard>
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-[13.5px] font-semibold text-[#1E2430]">
                      Average Sample Score
                    </h4>
                    <DemoBadge label="Demo" tone="slate" />
                  </div>
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="text-[32px] font-semibold leading-none tracking-[-0.02em] text-[#1E2430] tabular-nums">
                      {averageScore}
                    </span>
                    <span className="text-xs text-[#64748B]">/ 100</span>
                  </div>
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#EDF0F5]">
                    <div
                      className="h-full rounded-full bg-[#2E5E96]"
                      style={{ width: `${averageScore}%` }}
                    />
                  </div>
                  <p className="mt-2.5 text-[11.5px] leading-relaxed text-[#64748B]">
                    Mean across four static sample domains. Does not represent a live score.
                  </p>
                </SectionCard>

                <div className="flex-1">
                  <ThreatBreakdownCard categories={THREAT_CATEGORIES} />
                </div>
              </div>
            </div>

            <div className="cs-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF0F5] bg-[#F8F9FB] px-5 py-3">
                <span className="text-xs font-semibold text-[#1E2430]">
                  How Posture Analysis Works
                </span>
                <DemoBadge label="Conceptual Overview" tone="slate" />
              </div>
              <div className="grid grid-cols-1 divide-y divide-[#EDF0F5] md:grid-cols-3 md:divide-x md:divide-y-0">
                {ANALYSIS_EXPLAINERS.map((item) => {
                  const Icon = EXPLAINER_ICONS[item.iconName] || Layers;
                  return (
                    <div key={item.id} className="space-y-2 p-5">
                      <div className="flex items-center gap-2 text-[#2E5E96]">
                        <span className="rounded bg-[#EDF4FB] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#2E5E96]">
                          {item.step}
                        </span>
                        <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        <h4 className="text-[13.5px] font-semibold text-[#1E2430]">
                          {item.title}
                        </h4>
                      </div>
                      <p className="text-xs leading-relaxed text-[#64748B]">
                        {item.description}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
