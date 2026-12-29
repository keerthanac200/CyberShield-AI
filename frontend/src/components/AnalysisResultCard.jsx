import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardType,
  Info,
  Languages,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Upload,
} from 'lucide-react';

const LANGUAGE_NAME_MAP = {
  en: 'English',
  hi: 'Hindi',
  kn: 'Kannada',
  ta: 'Tamil',
  te: 'Telugu',
  ml: 'Malayalam',
  mr: 'Marathi',
  bn: 'Bengali',
  gu: 'Gujarati',
  pa: 'Punjabi',
  ur: 'Urdu',
};

function formatDetectedLanguage(value) {
  if (!value || typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (LANGUAGE_NAME_MAP[lower]) {
    return `${LANGUAGE_NAME_MAP[lower]} (${lower})`;
  }
  return trimmed.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

const RISK_STYLES = {
  critical: {
    badge: 'border-[#E6C2C2] bg-[#FAEDED] text-[#872B2B]',
    bar: 'bg-[#B84A4A]',
    label: 'Critical Risk',
    summary: 'Strong scam or fraud signals detected. Do not engage or share information.',
    icon: ShieldAlert,
  },
  high: {
    badge: 'border-[#EED0D0] bg-[#FDF2F2] text-[#9B3B3B]',
    bar: 'bg-[#C46060]',
    label: 'High Risk',
    summary: 'Multiple suspicious indicators found. Treat this message as unsafe until verified.',
    icon: ShieldAlert,
  },
  medium: {
    badge: 'border-[#EBD9AE] bg-[#FDF8EC] text-[#826016]',
    bar: 'bg-[#C29638]',
    label: 'Medium Risk',
    summary: 'Some caution signals appeared. Verify the sender through an independent official channel.',
    icon: AlertTriangle,
  },
  low: {
    badge: 'border-[#CBE3D7] bg-[#F0F7F4] text-[#246348]',
    bar: 'bg-[#3F8F6B]',
    label: 'Low Risk (Verify Independently)',
    summary: 'No strong scam patterns detected, though automated checks cannot guarantee safety.',
    icon: ShieldCheck,
  },
};

function ProviderBadge({ provider, isFallback }) {
  if (!provider) return null;

  if (provider === 'gemini' && !isFallback) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-[#D2E2F2] bg-[#EDF4FB] px-2 py-0.5 text-[11px] font-medium text-[#2E5E96]">
        <Bot className="h-3 w-3" aria-hidden="true" />
        AI Analysis (Gemini)
      </span>
    );
  }

  if (provider === 'rule_based' && isFallback) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-[#EBD9AE] bg-[#FDF8EC] px-2 py-0.5 text-[11px] font-medium text-[#826016]">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        Rule-Based Fallback
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-[#E5E9F0] bg-[#F3F5F8] px-2 py-0.5 text-[11px] font-medium text-[#475569]">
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

  const detectedLanguageRaw =
    result.detected_language ??
    result.language_detected ??
    result.language ??
    null;
  const detectedLanguageLabel = formatDetectedLanguage(detectedLanguageRaw);

  const StatusIcon = riskStyle?.icon || ShieldQuestion;

  return (
    <section
      aria-live="polite"
      className="cs-card cs-pastel-rise space-y-5 p-5 sm:p-6"
    >
      {/* Header verdict + numeric risk score */}
      <div className="flex flex-col gap-4 border-b border-[#EDF0F5] pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {isUnreadable ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#EBD9AE] bg-[#FDF8EC] px-2.5 py-1 text-xs font-semibold text-[#826016]">
                <ShieldQuestion className="h-3.5 w-3.5" aria-hidden="true" />
                Text Unreadable &mdash; Not Analyzed
              </span>
            ) : isUnknownRisk ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#EBD9AE] bg-[#FDF8EC] px-2.5 py-1 text-xs font-semibold text-[#826016]">
                <ShieldQuestion className="h-3.5 w-3.5" aria-hidden="true" />
                Unclassified Result &mdash; Cannot Verify Safety
              </span>
            ) : (
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${riskStyle.badge}`}
              >
                <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {riskStyle.label}
              </span>
            )}

            <ProviderBadge
              provider={result.analysis_provider}
              isFallback={Boolean(result.is_fallback)}
            />

            {detectedLanguageLabel && (
              <span className="inline-flex items-center gap-1 rounded-md border border-[#E4DFF2] bg-[#F4F2FA] px-2 py-0.5 text-[11px] font-medium text-[#564D7C]">
                <Languages className="h-3 w-3" aria-hidden="true" />
                Detected: {detectedLanguageLabel}
              </span>
            )}
          </div>

          {!isUnreadable && !isUnknownRisk && (
            <p className="text-[13px] font-medium text-[#1E2430]">
              {riskStyle.summary}
            </p>
          )}

          {result.is_fallback && (
            <p className="text-xs text-[#826016]">
              AI provider was unavailable or unconfigured, so automatic rule-based fallback
              checks were used for this assessment.
            </p>
          )}
        </div>

        {/* Numeric risk score */}
        {!isUnreadable && hasScore && (
          <div className="shrink-0 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] px-3.5 py-2 sm:min-w-[120px] sm:text-right">
            <p className="text-[10.5px] font-semibold tracking-wide text-[#64748B] uppercase">
              Risk Score
            </p>
            <p className="mt-0.5 text-[24px] font-semibold leading-none text-[#1E2430] tabular-nums">
              {result.risk_score}
              <span className="text-xs font-normal text-[#64748B]"> / 100</span>
            </p>
          </div>
        )}
      </div>

      {/* Risk bar */}
      {!isUnreadable && hasScore && (
        <div className="space-y-1.5">
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#EDF0F5]">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                riskStyle?.bar || 'bg-[#C29638]'
              }`}
              style={{
                width: `${Math.min(100, Math.max(0, result.risk_score))}%`,
              }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#64748B]">
            <span>0 (Low)</span>
            <span>Automated probabilistic signal &mdash; not a guarantee</span>
            <span>100 (Critical)</span>
          </div>
        </div>
      )}

      {/* Unreadable screenshot warning banner */}
      {isUnreadable && (
        <div className="space-y-3 rounded-lg border border-[#EBD9AE] bg-[#FDF8EC] p-4">
          <div className="flex items-start gap-2.5 text-xs leading-relaxed text-[#715312]">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-[#9B721D]"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">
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
          <h4 className="text-[11px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
            Assessment Summary
          </h4>
          <p className="text-[13.5px] leading-relaxed text-[#334155]">
            {result.explanation}
          </p>
        </div>
      )}

      {/* Indicators and recommendations */}
      {(indicators.length > 0 || actions.length > 0) && (
        <div className="grid grid-cols-1 gap-4 border-t border-[#EDF0F5] pt-4 lg:grid-cols-2">
          {indicators.length > 0 && (
            <div className="space-y-2.5 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-4">
              <h4 className="text-[11px] font-semibold tracking-[0.05em] text-[#872B2B] uppercase">
                Threat Indicators ({indicators.length})
              </h4>
              <ul className="space-y-2">
                {indicators.map((item, idx) => (
                  <li
                    key={`${item}-${idx}`}
                    className="flex items-start gap-2 text-xs leading-relaxed text-[#334155]"
                  >
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B84A4A]"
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
              className={`space-y-2.5 rounded-lg border border-[#D2E2F2] bg-[#EDF4FB]/70 p-4 ${
                indicators.length === 0 ? 'lg:col-span-2' : ''
              }`}
            >
              <h4 className="text-[11px] font-semibold tracking-[0.05em] text-[#2E5E96] uppercase">
                Recommended Next Steps
              </h4>
              <ul className="space-y-2">
                {actions.map((item, idx) => (
                  <li
                    key={`${item}-${idx}`}
                    className="flex items-start gap-2 text-xs leading-relaxed text-[#334155]"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2E5E96]"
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
        <div className="flex items-start gap-2 rounded-lg border border-[#E5E9F0] bg-[#F3F5F8] px-3.5 py-2.5 text-xs leading-relaxed text-[#475569]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2E5E96]" aria-hidden="true" />
          <div>
            <span className="font-semibold text-[#1E2430]">Disclaimer: </span>
            <span>{result.disclaimer}</span>
          </div>
        </div>
      )}
    </section>
  );
}
