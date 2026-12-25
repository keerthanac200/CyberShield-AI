import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardType,
  Info,
  ShieldAlert,
  ShieldQuestion,
  Upload,
} from 'lucide-react';

const RISK_STYLES = {
  critical: {
    badge: 'border-rose-500/40 bg-rose-500/15 text-rose-200',
    bar: 'bg-rose-500',
    border: 'border-rose-500/35',
    label: 'Critical Risk',
  },
  high: {
    badge: 'border-orange-500/40 bg-orange-500/15 text-orange-200',
    bar: 'bg-orange-400',
    border: 'border-orange-500/35',
    label: 'High Risk',
  },
  medium: {
    badge: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
    bar: 'bg-amber-400',
    border: 'border-amber-500/35',
    label: 'Medium Risk',
  },
  low: {
    badge: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200',
    bar: 'bg-cyan-400',
    border: 'border-cyan-500/30',
    label: 'Low Risk (Verify Independently)',
  },
};

function ProviderBadge({ provider, isFallback }) {
  if (!provider) return null;

  if (provider === 'gemini' && !isFallback) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/12 px-2.5 py-0.5 text-[11px] font-medium text-cyan-200">
        <Bot className="h-3.5 w-3.5" aria-hidden="true" />
        AI Analysis (Gemini)
      </span>
    );
  }

  if (provider === 'rule_based' && isFallback) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-medium text-amber-200">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        Rule-Based Fallback
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-500/40 bg-slate-800/70 px-2.5 py-0.5 text-[11px] font-medium text-slate-200">
      <Info className="h-3.5 w-3.5" aria-hidden="true" />
      Rule-Based Analysis
    </span>
  );
}

export default function AnalysisResultCard({
  result,
  isScreenshot = false,
  onUploadClearer = null,
  onUseMessageAnalyzer = null,
}) {
  if (!result) return null;

  const isUnreadable = isScreenshot && result.risk_level === null;
  const riskStyle = result.risk_level ? RISK_STYLES[result.risk_level] : null;
  const isUnknownRisk = !isUnreadable && !riskStyle;
  const hasScore =
    typeof result.risk_score === 'number' && !Number.isNaN(result.risk_score);

  const indicators = Array.isArray(result.suspicious_indicators)
    ? result.suspicious_indicators
    : [];
  const actions = Array.isArray(result.recommended_actions)
    ? result.recommended_actions
    : [];

  return (
    <section
      aria-live="polite"
      className={`space-y-5 rounded-2xl border bg-navy-950/75 p-5 shadow-lg shadow-black/20 sm:p-6 ${
        isUnreadable || isUnknownRisk
          ? 'border-amber-500/40'
          : riskStyle.border
      }`}
    >
      {/* Top status row */}
      <div className="flex flex-col gap-3 border-b border-navy-700/70 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {isUnreadable ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/45 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-200">
                <ShieldQuestion className="h-3.5 w-3.5" aria-hidden="true" />
                Text Unreadable &mdash; Not Analyzed
              </span>
            ) : isUnknownRisk ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/45 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-200">
                <ShieldQuestion className="h-3.5 w-3.5" aria-hidden="true" />
                Unclassified Result &mdash; Cannot Verify Safety
              </span>
            ) : (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${riskStyle.badge}`}
              >
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                {riskStyle.label}
              </span>
            )}

            <ProviderBadge
              provider={result.analysis_provider}
              isFallback={Boolean(result.is_fallback)}
            />
          </div>

          {result.is_fallback && (
            <p className="text-xs text-amber-200/90">
              AI provider was unavailable or unconfigured, so automatic rule-based
              fallback checks were used for this assessment.
            </p>
          )}
        </div>

        {/* Numeric risk score (never shown as 0 when unreadable/null) */}
        {!isUnreadable && hasScore && (
          <div className="min-w-[140px] rounded-xl border border-navy-700/80 bg-navy-900/90 px-4 py-2.5 text-left sm:text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Risk Score
            </p>
            <p className="mt-0.5 text-2xl font-bold text-white tabular-nums">
              {result.risk_score}
              <span className="text-xs font-normal text-slate-400"> / 100</span>
            </p>
          </div>
        )}
      </div>

      {/* Score progress bar */}
      {!isUnreadable && hasScore && (
        <div className="space-y-1.5">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-navy-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                riskStyle?.bar || 'bg-amber-400'
              }`}
              style={{
                width: `${Math.min(100, Math.max(0, result.risk_score))}%`,
              }}
            />
          </div>
          <p className="text-[11px] text-slate-400">
            Score reflects automated risk signals (0&ndash;100) and is probabilistic,
            not a guarantee of safety or fraud.
          </p>
        </div>
      )}

      {/* Explicit warning banner when screenshot text was unreadable */}
      {isUnreadable && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4">
          <div className="flex items-start gap-2.5 text-xs leading-relaxed text-amber-100">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-amber-200">
                This screenshot was NOT classified as safe.
              </p>
              <p className="mt-1 text-amber-100/90">
                Because no readable text could be extracted, automated scam checks did
                not run. Re-upload a clearer screenshot or paste the message text
                directly into the Message Analyzer.
              </p>
            </div>
          </div>

          {(onUploadClearer || onUseMessageAnalyzer) && (
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {onUploadClearer && (
                <button
                  type="button"
                  onClick={onUploadClearer}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-100 transition-colors hover:bg-amber-500/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Upload clearer screenshot</span>
                </button>
              )}
              {onUseMessageAnalyzer && (
                <button
                  type="button"
                  onClick={onUseMessageAnalyzer}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/45 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <ClipboardType className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open Message Analyzer</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Explanation */}
      {result.explanation && (
        <div className="space-y-1.5">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Explanation
          </h4>
          <p className="text-sm leading-relaxed text-slate-200">
            {result.explanation}
          </p>
        </div>
      )}

      {/* Suspicious indicators & recommended actions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {indicators.length > 0 && (
          <div className="space-y-2.5 rounded-xl border border-navy-700/70 bg-navy-900/75 p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-rose-300">
              Suspicious Indicators ({indicators.length})
            </h4>
            <ul className="space-y-2">
              {indicators.map((item, idx) => (
                <li
                  key={`${item}-${idx}`}
                  className="flex items-start gap-2 text-xs leading-relaxed text-slate-200"
                >
                  <AlertTriangle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {actions.length > 0 && (
          <div
            className={`space-y-2.5 rounded-xl border border-navy-700/70 bg-navy-900/75 p-4 ${
              indicators.length === 0 ? 'lg:col-span-2' : ''
            }`}
          >
            <h4 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
              Recommended Actions
            </h4>
            <ul className="space-y-2">
              {actions.map((item, idx) => (
                <li
                  key={`${item}-${idx}`}
                  className="flex items-start gap-2 text-xs leading-relaxed text-slate-200"
                >
                  <CheckCircle2
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Verbatim API disclaimer */}
      {result.disclaimer && (
        <div className="flex items-start gap-2.5 rounded-xl border border-cyan-500/20 bg-navy-900/80 px-4 py-3 text-xs leading-relaxed text-slate-300">
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400"
            aria-hidden="true"
          />
          <div>
            <span className="font-semibold text-cyan-200">Disclaimer: </span>
            <span>{result.disclaimer}</span>
          </div>
        </div>
      )}
    </section>
  );
}
