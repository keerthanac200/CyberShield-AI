import { useState } from 'react';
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
  ShieldCheck,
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
  Strong: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
  Attention: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
  'Review Needed': 'border-orange-500/35 bg-orange-500/12 text-orange-300',
};

export default function SecurityAnalysisPage() {
  const [viewState, setViewState] = useState('ready');
  const [selectedDomainId, setSelectedDomainId] = useState(SECURITY_DOMAINS[0].id);
  const [analyzerTab, setAnalyzerTab] = useState('message');
  const [prefilledMessage, setPrefilledMessage] = useState('');

  function handleSwitchToMessageAnalyzer(extractedText = '') {
    setPrefilledMessage(extractedText || '');
    setAnalyzerTab('message');
  }

  const selectedDomain =
    SECURITY_DOMAINS.find((domain) => domain.id === selectedDomainId) ||
    SECURITY_DOMAINS[0];

  const averageScore = Math.round(
    SECURITY_DOMAINS.reduce((sum, domain) => sum + domain.score, 0) /
      SECURITY_DOMAINS.length
  );

  return (
    <div className="space-y-6">
      <PageHeaderBanner
        icon={ScanSearch}
        title="Security Analysis"
        description="Run live scam analysis on suspicious messages or screenshots using the CyberShield AI backend. Posture domain cards below remain static illustrative demo data."
        badges={[
          { label: 'Live Scam Analyzers', tone: 'cyan' },
          { label: 'Posture Cards Are Demo Data', tone: 'amber' },
        ]}
        actions={<BackendStatusBadge showRetry />}
      />

      {/* Live API Scam Analyzers */}
      <SectionCard>
        <div className="flex flex-col gap-3 border-b border-navy-700/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-semibold tracking-tight text-white">
              Live Scam Analyzers
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Connected to CyberShield AI backend endpoints for text messages and
              screenshot OCR scanning.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Choose analyzer mode"
            className="inline-flex w-fit items-center gap-1 rounded-xl border border-navy-700/80 bg-navy-950/90 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={analyzerTab === 'message'}
              onClick={() => setAnalyzerTab('message')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                analyzerTab === 'message'
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-sm shadow-cyan-500/20'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <MessageSquareWarning className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Message Analyzer</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={analyzerTab === 'screenshot'}
              onClick={() => setAnalyzerTab('screenshot')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                analyzerTab === 'screenshot'
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-sm shadow-cyan-500/20'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <ImageUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Screenshot Scanner</span>
            </button>
          </div>
        </div>

        <div className="mt-5">
          {analyzerTab === 'message' ? (
            <MessageAnalyzerPanel initialMessage={prefilledMessage} />
          ) : (
            <ScreenshotAnalyzerPanel
              onSwitchToMessageAnalyzer={handleSwitchToMessageAnalyzer}
            />
          )}
        </div>
      </SectionCard>

      {/* Demo posture section heading + preview toggle */}
      <div className="flex flex-col gap-3 border-t border-navy-700/70 pt-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold tracking-tight text-white">
              Illustrative Posture Domains
            </h3>
            <DemoBadge label="Static Demo Data" tone="amber" />
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Static educational posture checks and conceptual workflow &mdash; not live telemetry.
          </p>
        </div>
        <ViewStateToggle value={viewState} onChange={setViewState} />
      </div>

      {viewState === 'loading' ? (
        <StatePanel
          variant="loading"
          isPreviewState
          title="Security analysis skeleton preview"
          description="Demonstrating the loading state for future domain posture computations. No live analysis is running."
          skeletonCount={4}
        />
      ) : viewState === 'error' ? (
        <StatePanel
          variant="error"
          isPreviewState
          title="Simulated analysis service error"
          description="Shows how an interrupted posture-scoring request is surfaced clearly to the user. Live message and screenshot analysis are available above."
          actionLabel="Return to sample analysis"
          onAction={() => setViewState('ready')}
        />
      ) : viewState === 'empty' ? (
        <StatePanel
          variant="empty"
          isPreviewState
          title="No analysis snapshots available"
          description="Preview of the empty state displayed before an environment completes its first baseline assessment."
          actionLabel="Show sample analysis"
          onAction={() => setViewState('ready')}
        />
      ) : (
        <>
          {/* Interactive Domain Posture Workspace */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <div className="space-y-6 xl:col-span-2">
              {/* Selectable domain grid */}
              <SectionCard>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold tracking-tight text-white">
                        Risk Domain Explorer
                      </h3>
                      <DemoBadge label="Sample Scores" tone="blue" />
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      Select a security domain below to inspect its placeholder checks
                      and explanatory guidance.
                    </p>
                  </div>
                </div>

                <div
                  role="tablist"
                  aria-label="Sample security posture domains"
                  className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2"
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
                        className={`rounded-xl border p-4 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                          isSelected
                            ? 'border-cyan-500/60 bg-gradient-to-br from-blue-600/15 via-cyan-500/10 to-transparent shadow-inner shadow-cyan-500/10'
                            : 'border-navy-700/80 bg-navy-950/60 hover:border-navy-600 hover:bg-navy-850/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-semibold text-white">
                            {domain.name}
                          </span>
                          <span
                            className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${DOMAIN_STATUS_STYLES[domain.status] || DOMAIN_STATUS_STYLES.Strong}`}
                          >
                            {domain.status}
                          </span>
                        </div>

                        <div className="mt-3 flex items-baseline justify-between gap-2">
                          <span className="text-2xl font-bold text-white tabular-nums">
                            {domain.score}
                            <span className="text-xs font-normal text-slate-400">
                              {' '}
                              / 100
                            </span>
                          </span>
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {domain.findingsCount} sample{' '}
                            {domain.findingsCount === 1 ? 'finding' : 'findings'}
                          </span>
                        </div>

                        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-navy-800">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              domain.score >= 88
                                ? 'bg-emerald-400'
                                : domain.score >= 80
                                  ? 'bg-cyan-400'
                                  : 'bg-amber-400'
                            }`}
                            style={{ width: `${domain.score}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Selected domain detail panel */}
                <div
                  role="tabpanel"
                  aria-label={`${selectedDomain.name} details`}
                  className="mt-5 rounded-xl border border-navy-700/80 bg-navy-950/65 p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold text-white">
                        {selectedDomain.name} &mdash; Sample Breakdown
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-slate-300">
                        {selectedDomain.summary}
                      </p>
                    </div>
                    <DemoBadge label="Placeholder Checks" tone="slate" />
                  </div>

                  <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
                    {selectedDomain.checks.map((check) => (
                      <div
                        key={check.label}
                        className="rounded-lg border border-navy-700/60 bg-navy-900/90 p-3"
                      >
                        <div className="flex items-start gap-2">
                          {check.ok ? (
                            <CheckCircle2
                              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                              aria-hidden="true"
                            />
                          ) : (
                            <AlertCircle
                              className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                              aria-hidden="true"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-slate-200">
                              {check.label}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-400">
                              {check.value}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 flex items-start gap-2 rounded-lg border border-cyan-500/20 bg-cyan-500/5 px-3.5 py-2.5 text-xs leading-relaxed text-slate-300">
                    <Info
                      className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="font-semibold text-cyan-200">
                        Example Guidance:{' '}
                      </strong>
                      {selectedDomain.guidance}
                    </span>
                  </div>
                </div>
              </SectionCard>
            </div>

            {/* Right column: Summary + reused ThreatBreakdownCard */}
            <div className="flex flex-col gap-6 xl:col-span-1">
              <SectionCard className="bg-gradient-to-b from-cyan-500/8 to-transparent">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-400 ring-1 ring-emerald-500/25">
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <h3 className="text-base font-semibold text-white">
                      Average Sample Score
                    </h3>
                  </div>
                  <DemoBadge label="Demo" tone="slate" />
                </div>

                <div className="mt-4 flex items-baseline gap-2">
                  <span className="text-4xl font-bold tracking-tight text-white tabular-nums">
                    {averageScore}
                  </span>
                  <span className="text-sm text-slate-400">/ 100</span>
                </div>
                <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-navy-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400"
                    style={{ width: `${averageScore}%` }}
                  />
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-400">
                  Simple mean across the four static sample domains above. Does not
                  represent a live organization score.
                </p>
              </SectionCard>

              <div className="flex-1">
                <ThreatBreakdownCard categories={THREAT_CATEGORIES} />
              </div>
            </div>
          </div>

          {/* Explanatory methodology section */}
          <section aria-labelledby="analysis-methodology-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3
                  id="analysis-methodology-heading"
                  className="text-base font-semibold tracking-tight text-white"
                >
                  How Security Analysis Works
                </h3>
                <p className="text-xs text-slate-400">
                  Conceptual workflow overview for future backend stages (explanatory copy only).
                </p>
              </div>
              <DemoBadge label="Architecture Overview" tone="cyan" />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {ANALYSIS_EXPLAINERS.map((item) => {
                const Icon = EXPLAINER_ICONS[item.iconName] || Layers;
                return (
                  <article
                    key={item.id}
                    className="rounded-2xl border border-navy-700/80 bg-navy-900/85 p-5 shadow-lg shadow-black/20"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/12 text-cyan-400 ring-1 ring-cyan-500/25">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <span className="font-mono text-xs font-semibold text-slate-500">
                        Step {item.step}
                      </span>
                    </div>
                    <h4 className="mt-4 text-sm font-semibold text-white">
                      {item.title}
                    </h4>
                    <p className="mt-2 text-xs leading-relaxed text-slate-400">
                      {item.description}
                    </p>
                  </article>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
