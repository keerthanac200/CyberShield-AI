import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardType,
  Info,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Upload,
} from 'lucide-react';

const RISK_STYLES = {
  critical: {
    badge: 'border-[#EFCACA] bg-[#FDF2F2] text-[#A62626]',
    bar: 'bg-[#C53030]',
    topBorder: 'border-t-[#C53030]',
    label: 'Critical Risk',
    summary: 'Strong scam or fraud signals detected. Do not engage or share information.',
    icon: ShieldAlert,
    iconColor: 'text-[#A62626]',
  },
  high: {
    badge: 'border-[#F2D2B8] bg-[#FEF5EE] text-[#A84A1A]',
    bar: 'bg-[#D06324]',
    topBorder: 'border-t-[#D06324]',
    label: 'High Risk',
    summary: 'Multiple suspicious indicators found. Treat this message as unsafe until verified.',
    icon: ShieldAlert,
    iconColor: 'text-[#A84A1A]',
  },
  medium: {
    badge: 'border-[#EAD9AE] bg-[#FCF8EC] text-[#8C6214]',
    bar: 'bg-[#C28B20]',
    topBorder: 'border-t-[#C28B20]',
    label: 'Medium Risk',
    summary: 'Some caution signals appeared. Verify the sender through an independent official channel.',
    icon: AlertTriangle,
    iconColor: 'text-[#8C6214]',
  },
  low: {
    badge: 'border-[#C5E0D0] bg-[#F1F8F4] text-[#1D6B48]',
    bar: 'bg-[#2A855C]',
    topBorder: 'border-t-[#2A855C]',
    label: 'Low Risk (Verify Independently)',
    summary: 'No strong scam patterns detected, though automated checks cannot guarantee safety.',
    icon: ShieldCheck,
    iconColor: 'text-[#1D6B48]',
  },
};

function ProviderBadge({ provider, isFallback }) {
  if (!provider) return null;

  if (provider === 'gemini' && !isFallback) {
    return (
      <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#C9D8E8] bg-[#EEF3F9] px-2 py-0.5 text-[11px] font-medium text-[#315E91]">
        <Bot className="h-3 w-3" aria-hidden="true" />
        AI Analysis (Gemini)
      </span>
    );
  }

  if (provider === 'rule_based' && isFallback) {
    return (
      <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#EAD9AE] bg-[#FCF8EC] px-2 py-0.5 text-[11px] font-medium text-[#8C6214]">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        Rule-Based Fallback
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#E6E5DF] bg-[#F3F1EB] px-2 py-0.5 text-[11px] font-medium text-[#4B5565]">
      <Info className="h-3 w-3" aria-hidden="true" />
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

  const StatusIcon = riskStyle?.icon || ShieldQuestion;

  return (
    <section
      aria-live="polite"
      className={`cs-card space-y-5 border-t-[3px] p-5 ${
        isUnreadable || isUnknownRisk ? 'border-t-[#C28B20]' : riskStyle.topBorder
      }`}
    >
      {/* Header verdict + numeric risk score */}
      <div className="flex flex-col gap-4 border-b border-[#EEEDE8] pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {isUnreadable ? (
              <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#EAD9AE] bg-[#FCF8EC] px-2.5 py-1 text-xs font-semibold text-[#8C6214]">
                <ShieldQuestion className="h-3.5 w-3.5" aria-hidden="true" />
                Text Unreadable &mdash; Not Analyzed
              </span>
            ) : isUnknownRisk ? (
              <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#EAD9AE] bg-[#FCF8EC] px-2.5 py-1 text-xs font-semibold text-[#8C6214]">
                <ShieldQuestion className="h-3.5 w-3.5" aria-hidden="true" />
                Unclassified Result &mdash; Cannot Verify Safety
              </span>
            ) : (
              <span
                className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1 text-xs font-semibold ${riskStyle.badge}`}
              >
                <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {riskStyle.label}
              </span>
            )}

            <ProviderBadge
              provider={result.analysis_provider}
              isFallback={Boolean(result.is_fallback)}
            />
          </div>

          {!isUnreadable && !isUnknownRisk && (
            <p className="text-[13px] font-medium text-[#202938]">
              {riskStyle.summary}
            </p>
          )}

          {result.is_fallback && (
            <p className="text-xs text-[#8C6214]">
              AI provider was unavailable or unconfigured, so automatic rule-based fallback
              checks were used for this assessment.
            </p>
          )}
        </div>

        {/* Numeric risk score (strictly omitted when unreadable/null) */}
        {!isUnreadable && hasScore && (
          <div className="shrink-0 rounded-md border border-[#E6E5DF] bg-[#F8F7F3] px-3.5 py-2 sm:min-w-[120px] sm:text-right">
            <p className="text-[10.5px] font-medium tracking-wide text-[#697586] uppercase">
              Risk Score
            </p>
            <p className="mt-0.5 text-[24px] font-semibold leading-none text-[#202938] tabular-nums">
              {result.risk_score}
              <span className="text-xs font-normal text-[#697586]"> / 100</span>
            </p>
          </div>
        )}
      </div>

      {/* Risk bar */}
      {!isUnreadable && hasScore && (
        <div className="space-y-1.5">
          <div className="h-2 w-full overflow-hidden rounded-[3px] bg-[#ECE9E1]">
            <div
              className={`h-full rounded-[3px] transition-all duration-300 ${
                riskStyle?.bar || 'bg-[#C28B20]'
              }`}
              style={{
                width: `${Math.min(100, Math.max(0, result.risk_score))}%`,
              }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#697586]">
            <span>0 (Low)</span>
            <span>Automated probabilistic signal &mdash; not a guarantee</span>
            <span>100 (Critical)</span>
          </div>
        </div>
      )}

      {/* Unreadable screenshot warning banner */}
      {isUnreadable && (
        <div className="space-y-3 rounded-md border border-[#EAD9AE] bg-[#FCF8EC] p-4">
          <div className="flex items-start gap-2.5 text-xs leading-relaxed text-[#6B4A0E]">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-[#8C6214]"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-[#6B4A0E]">
                This screenshot was NOT classified as safe.
              </p>
              <p className="mt-1">
                Because no readable text could be extracted, automated scam checks did not
                run. Re-upload a clearer screenshot or paste the message text directly into
                the Message Analyzer.
              </p>
            </div>
          </div>

          {(onUploadClearer || onUseMessageAnalyzer) && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {onUploadClearer && (
                <button
                  type="button"
                  onClick={onUploadClearer}
                  className="cs-btn-secondary h-8 px-3 text-xs"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Upload clearer screenshot</span>
                </button>
              )}
              {onUseMessageAnalyzer && (
                <button
                  type="button"
                  onClick={onUseMessageAnalyzer}
                  className="cs-btn-primary h-8 px-3 text-xs"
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
          <h4 className="text-[11px] font-semibold tracking-wide text-[#697586] uppercase">
            Assessment Summary
          </h4>
          <p className="text-[13.5px] leading-relaxed text-[#4B5565]">
            {result.explanation}
          </p>
        </div>
      )}

      {/* Indicators and recommendations */}
      {(indicators.length > 0 || actions.length > 0) && (
        <div className="grid grid-cols-1 gap-4 border-t border-[#EEEDE8] pt-4 lg:grid-cols-2">
          {indicators.length > 0 && (
            <div className="space-y-2.5 rounded-md border border-[#E6E5DF] bg-[#F8F7F3] p-4">
              <h4 className="text-[11px] font-semibold tracking-wide text-[#A62626] uppercase">
                Threat Indicators ({indicators.length})
              </h4>
              <ul className="space-y-2">
                {indicators.map((item, idx) => (
                  <li
                    key={`${item}-${idx}`}
                    className="flex items-start gap-2 text-xs leading-relaxed text-[#202938]"
                  >
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C28B20]"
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
              className={`space-y-2.5 rounded-md border border-[#C9D8E8] bg-[#EEF3F9]/60 p-4 ${
                indicators.length === 0 ? 'lg:col-span-2' : ''
              }`}
            >
              <h4 className="text-[11px] font-semibold tracking-wide text-[#315E91] uppercase">
                Recommended Next Steps
              </h4>
              <ul className="space-y-2">
                {actions.map((item, idx) => (
                  <li
                    key={`${item}-${idx}`}
                    className="flex items-start gap-2 text-xs leading-relaxed text-[#202938]"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#315E91]"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Verbatim API disclaimer */}
      {result.disclaimer && (
        <div className="flex items-start gap-2 rounded-md border border-[#E6E5DF] bg-[#F3F1EB]/70 px-3.5 py-2.5 text-xs leading-relaxed text-[#4B5565]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#315E91]" aria-hidden="true" />
          <div>
            <span className="font-semibold text-[#202938]">Disclaimer: </span>
            <span>{result.disclaimer}</span>
          </div>
        </div>
      )}
    </section>
  );
}
