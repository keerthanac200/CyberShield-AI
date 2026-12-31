import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Globe,
  Info,
  Link2,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  Search,
} from 'lucide-react';
import { analyzeUrl } from '../services/cybershieldApi.js';
import BrandedLoader from './BrandedLoader.jsx';
import StatePanel from './StatePanel.jsx';

const ACTION_STYLES = {
  allow: {
    label: 'Allow',
    headline: 'No immediate block recommended',
    description: 'Static checks found no strong reason to block this URL. Always verify independently before entering sensitive info.',
    badge: 'border-[#CBE3D7] bg-[#F0F7F4] text-[#246348]',
    banner: 'border-[#CBE3D7] bg-[#F0F7F4]/70',
    icon: ShieldCheck,
    iconColor: 'text-[#246348]',
  },
  warn: {
    label: 'Warn',
    headline: 'Proceed with caution',
    description: 'Suspicious characteristics were detected. Do not enter passwords, OTPs, or payment details unless independently verified.',
    badge: 'border-[#EBD9AE] bg-[#FDF8EC] text-[#826016]',
    banner: 'border-[#EBD9AE] bg-[#FDF8EC]/70',
    icon: AlertTriangle,
    iconColor: 'text-[#826016]',
  },
  block: {
    label: 'Block',
    headline: 'Avoid opening this link',
    description: 'Strong phishing, spoofing, or unsafe link signals were found. Do not visit or share this URL.',
    badge: 'border-[#E6C2C2] bg-[#FAEDED] text-[#872B2B]',
    banner: 'border-[#E6C2C2] bg-[#FAEDED]/70',
    icon: ShieldBan,
    iconColor: 'text-[#872B2B]',
  },
};

const RISK_STYLES = {
  critical: {
    label: 'Critical Risk',
    badge: 'border-[#E6C2C2] bg-[#FAEDED] text-[#872B2B]',
    bar: 'bg-[#B84A4A]',
  },
  high: {
    label: 'High Risk',
    badge: 'border-[#EED0D0] bg-[#FDF2F2] text-[#9B3B3B]',
    bar: 'bg-[#C46060]',
  },
  medium: {
    label: 'Medium Risk',
    badge: 'border-[#EBD9AE] bg-[#FDF8EC] text-[#826016]',
    bar: 'bg-[#C29638]',
  },
  low: {
    label: 'Low Risk',
    badge: 'border-[#CBE3D7] bg-[#F0F7F4] text-[#246348]',
    bar: 'bg-[#3F8F6B]',
  },
};

const CHECK_POINTS = [
  'Static inspection only — CyberShield AI does not visit or execute the webpage',
  'Recommended browser navigation action: Allow, Warn, or Block',
  'Normalized hostname, scheme check, and query-parameter redaction',
  'Detailed risk score, threat indicators, explanation, and safety steps',
];

function validateUrlInput(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return 'Please enter a website URL to analyze.';
  }
  if (trimmed.length > 2048) {
    return 'URL cannot exceed 2,048 characters.';
  }
  try {
    const parsed = new URL(trimmed);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return 'Only http:// and https:// website URLs are supported.';
    }
    if (!parsed.hostname) {
      return 'Please include a valid website domain (e.g., https://example.com).';
    }
  } catch {
    return 'Please enter a valid URL starting with https:// or http://.';
  }
  return null;
}

function ListSection({ title, items, icon: Icon, containerClass, titleClass, iconClass }) {
  if (!Array.isArray(items) || items.length === 0) return null;

  return (
    <div className={`space-y-2.5 rounded-lg border p-4 ${containerClass}`}>
      <h4 className={`flex items-center gap-2 text-[11px] font-semibold tracking-[0.05em] uppercase ${titleClass}`}>
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{title} ({items.length})</span>
      </h4>
      <ul className="space-y-2">
        {items.map((item, idx) => (
          <li
            key={`${title}-${idx}`}
            className="flex items-start gap-2 text-xs leading-relaxed text-[#334155]"
          >
            <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${iconClass}`} aria-hidden="true" />
            <span className="break-words">{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function UrlAnalyzerPanel() {
  const [urlInput, setUrlInput] = useState('');
  const [includeAi, setIncludeAi] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const abortRef = useRef(null);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  async function handleSubmit(event) {
    if (event) event.preventDefault();

    const localError = validateUrlInput(urlInput);
    if (localError) {
      setValidationError(localError);
      setError('');
      setResult(null);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setValidationError('');
    setError('');
    setResult(null);
    setIsLoading(true);

    try {
      const response = await analyzeUrl(urlInput.trim(), {
        includeAi,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setResult(response);
    } catch (err) {
      if (controller.signal.aborted || err?.code === 'aborted') return;
      setError(err?.message || 'Unable to analyze this URL right now.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsLoading(false);
    }
  }

  function handleReset() {
    if (abortRef.current) abortRef.current.abort();
    setUrlInput('');
    setValidationError('');
    setError('');
    setResult(null);
    setIsLoading(false);
  }

  const actionKey = String(result?.action || '').toLowerCase();
  const actionStyle = ACTION_STYLES[actionKey] || {
    label: result?.action || 'Review',
    headline: 'Review analysis details below',
    description: 'Inspect the backend risk assessment and recommended actions carefully.',
    badge: 'border-[#E5E9F0] bg-[#F3F5F8] text-[#475569]',
    banner: 'border-[#E5E9F0] bg-[#F8F9FB]',
    icon: Info,
    iconColor: 'text-[#475569]',
  };
  const ActionIcon = actionStyle.icon;

  const riskKey = String(result?.risk_level || '').toLowerCase();
  const riskStyle = RISK_STYLES[riskKey] || {
    label: result?.risk_level || 'Unknown Risk',
    badge: 'border-[#E5E9F0] bg-[#F3F5F8] text-[#475569]',
    bar: 'bg-[#94A3B8]',
  };
  const hasScore =
    typeof result?.risk_score === 'number' && !Number.isNaN(result.risk_score);

  const seenIndicators = new Set();
  const suspiciousIndicators = Array.isArray(result?.suspicious_indicators)
    ? result.suspicious_indicators.filter((item) => {
        if (typeof item !== 'string') return true;
        const normalized = item.trim().toLowerCase();
        if (!normalized || seenIndicators.has(normalized)) return false;
        seenIndicators.add(normalized);
        return true;
      })
    : [];
  const uniqueSuspiciousCharacteristics = Array.isArray(result?.suspicious_characteristics)
    ? result.suspicious_characteristics.filter((item) => {
        if (typeof item !== 'string') return true;
        const normalized = item.trim().toLowerCase();
        if (!normalized || seenIndicators.has(normalized)) return false;
        seenIndicators.add(normalized);
        return true;
      })
    : [];

  return (
    <div className="space-y-5">
      {/* Input card */}
      <form onSubmit={handleSubmit} className="cs-card space-y-4 p-5 sm:p-6">
        <div className="space-y-1">
          <label
            htmlFor="url-analyzer-input"
            className="block text-[14px] font-semibold text-[#1E2430]"
          >
            Website URL
          </label>
          <p className="text-xs text-[#64748B]">
            Paste a full link starting with <span className="font-mono text-[#334155]">https://</span> or{' '}
            <span className="font-mono text-[#334155]">http://</span> to check for phishing, spoofing, or unsafe patterns.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Link2
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
              aria-hidden="true"
            />
            <input
              id="url-analyzer-input"
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={urlInput}
              onChange={(event) => {
                setUrlInput(event.target.value);
                if (validationError) setValidationError('');
                if (error) setError('');
              }}
              placeholder="https://example.com/path"
              disabled={isLoading}
              className="cs-input h-10 w-full pl-9 pr-3 font-mono text-[13px]"
            />
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="submit"
              disabled={isLoading || !urlInput.trim()}
              className="cs-btn-primary h-10 flex-1 px-5 text-[13px] sm:flex-none"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>{isLoading ? 'Analyzing...' : 'Analyze URL'}</span>
            </button>

            {(urlInput || result || error) && (
              <button
                type="button"
                onClick={handleReset}
                disabled={isLoading}
                className="cs-btn-secondary h-10 px-3.5 text-[13px]"
                aria-label="Clear URL input and results"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Clear</span>
              </button>
            )}
          </div>
        </div>

        {validationError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-[#E6C2C2] bg-[#FAEDED] px-3.5 py-2.5 text-xs text-[#872B2B]"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{validationError}</span>
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-[#EDF0F5] pt-3.5 sm:flex-row sm:items-start sm:justify-between">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#475569]">
            <input
              type="checkbox"
              checked={includeAi}
              onChange={(event) => setIncludeAi(event.target.checked)}
              disabled={isLoading}
              className="h-4 w-4 rounded border-[#CBD3DE] accent-[#2E5E96]"
            />
            <span>Include AI explanation (optional, may take slightly longer)</span>
          </label>

          <div className="flex items-start gap-2 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] px-3 py-2 text-[11.5px] leading-relaxed text-[#475569] sm:max-w-md">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64748B]" aria-hidden="true" />
            <span>
              Inspected safely without opening the URL. URL analysis uses static inspection;
              CyberShield AI does not visit the submitted website.{' '}
              <Link
                to="/privacy"
                className="whitespace-nowrap font-medium text-[#2E5E96] underline decoration-[#2E5E96]/40 underline-offset-2 transition-colors hover:text-[#244D7D] focus:outline-none focus-visible:rounded focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30"
              >
                How your data is handled
              </Link>
            </span>
          </div>
        </div>
      </form>

      {/* Loading state */}
      {isLoading && (
        <BrandedLoader
          variant="panel"
          label="Scanning URL..."
          description="Checking hostname, scheme, spoofing indicators, and risk signals via the CyberShield AI backend."
          className="min-h-[260px]"
        />
      )}

      {/* Error state */}
      {!isLoading && error && (
        <StatePanel
          variant="error"
          title="URL analysis failed"
          description={error}
          actionLabel={urlInput.trim() ? 'Retry analysis' : undefined}
          onAction={urlInput.trim() ? () => handleSubmit() : undefined}
        />
      )}

      {/* Real backend result */}
      {!isLoading && !error && result && (
        <section aria-live="polite" className="cs-card cs-pastel-rise space-y-5 p-5 sm:p-6">
          {/* Action Banner */}
          <div
            className={`flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${actionStyle.banner}`}
          >
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/80 bg-white">
                <ActionIcon className={`h-5 w-5 ${actionStyle.iconColor}`} aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${actionStyle.badge}`}
                  >
                    Action: {actionStyle.label}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize ${riskStyle.badge}`}
                  >
                    {riskStyle.label}
                  </span>
                  {result.analysis_provider && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#E5E9F0] bg-white px-2 py-0.5 text-[11px] font-medium text-[#475569]">
                      <Bot className="h-3 w-3 text-[#2E5E96]" aria-hidden="true" />
                      {result.analysis_provider === 'gemini'
                        ? 'Gemini AI'
                        : result.is_fallback
                        ? 'Rule-Based Fallback'
                        : 'Rule-Based'}
                    </span>
                  )}
                  {result.cached && (
                    <span className="inline-flex items-center rounded-md border border-[#E4DFF2] bg-[#F4F2FA] px-2 py-0.5 text-[11px] font-medium text-[#564D7C]">
                      Cached
                    </span>
                  )}
                </div>
                <p className="text-[14px] font-semibold text-[#1E2430]">
                  {actionStyle.headline}
                </p>
                <p className="text-xs leading-relaxed text-[#475569]">
                  {actionStyle.description}
                </p>
              </div>
            </div>

            {hasScore && (
              <div className="shrink-0 rounded-lg border border-[#E5E9F0] bg-white px-4 py-2.5 sm:min-w-[120px] sm:text-right">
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

          {/* Score bar */}
          {hasScore && (
            <div className="space-y-1.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#EDF0F5]">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${riskStyle.bar}`}
                  style={{ width: `${Math.min(100, Math.max(0, result.risk_score))}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                <span>0 (Low)</span>
                <span>Automated assessment &mdash; not a guarantee</span>
                <span>100 (Critical)</span>
              </div>
            </div>
          )}

          {/* Normalized URL metadata */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3.5 sm:col-span-2">
              <p className="flex items-center gap-1.5 text-[10.5px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                Normalized Host
              </p>
              <p className="mt-1 break-all font-mono text-[13px] font-medium text-[#1E2430]">
                {result.normalized_host || 'Unavailable'}
              </p>
            </div>

            <div className="rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3.5">
              <p className="text-[10.5px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                Scheme
              </p>
              <p className="mt-1 font-mono text-[13px] font-medium text-[#1E2430]">
                {result.scheme || 'Unavailable'}
              </p>
            </div>

            {result.sanitized_url && (
              <div className="rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3.5 sm:col-span-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[10.5px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                    Sanitized URL
                  </p>
                  {result.has_query_params && (
                    <span className="text-[11px] text-[#64748B]">
                      Query values / fragments redacted for privacy
                    </span>
                  )}
                </div>
                <p className="mt-1 break-all font-mono text-xs text-[#334155]">
                  {result.sanitized_url}
                </p>
              </div>
            )}
          </div>

          {/* Explanation */}
          {result.explanation && (
            <div className="space-y-1.5">
              <h4 className="text-[11px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                Analysis Explanation
              </h4>
              <p className="text-[13.5px] leading-relaxed text-[#334155]">
                {result.explanation}
              </p>
            </div>
          )}

          {/* Evidence & action lists */}
          <div className="grid grid-cols-1 gap-4 border-t border-[#EDF0F5] pt-4 lg:grid-cols-2">
            <ListSection
              title="Confirmed Threats"
              items={result.confirmed_threats}
              icon={ShieldAlert}
              containerClass="border-[#E6C2C2] bg-[#FAEDED]/60"
              titleClass="text-[#872B2B]"
              iconClass="text-[#B84A4A]"
            />

            <ListSection
              title="Suspicious Indicators"
              items={suspiciousIndicators}
              icon={AlertTriangle}
              containerClass="border-[#EED0D0] bg-[#FDF2F2]/60"
              titleClass="text-[#9B3B3B]"
              iconClass="text-[#C46060]"
            />

            <ListSection
              title="Suspicious Characteristics"
              items={uniqueSuspiciousCharacteristics}
              icon={AlertCircle}
              containerClass="border-[#EBD9AE] bg-[#FDF8EC]/60"
              titleClass="text-[#826016]"
              iconClass="text-[#C29638]"
            />

            <ListSection
              title="Informational Observations"
              items={result.informational_observations}
              icon={Info}
              containerClass="border-[#E5E9F0] bg-[#F8F9FB]"
              titleClass="text-[#475569]"
              iconClass="text-[#64748B]"
            />

            {Array.isArray(result.recommended_actions) &&
              result.recommended_actions.length > 0 && (
                <div className="space-y-2.5 rounded-lg border border-[#D2E2F2] bg-[#EDF4FB]/70 p-4 lg:col-span-2">
                  <h4 className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.05em] text-[#2E5E96] uppercase">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Recommended Actions</span>
                  </h4>
                  <ul className="space-y-2">
                    {result.recommended_actions.map((item, idx) => (
                      <li
                        key={`rec-${idx}`}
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
      )}

      {/* Empty / initial state */}
      {!isLoading && !error && !result && (
        <div className="cs-card p-6 sm:p-7">
          <p className="text-[11px] font-semibold tracking-[0.05em] text-[#2E5E96] uppercase">
            Ready to Scan
          </p>
          <h3 className="mt-1.5 text-[16px] font-semibold text-[#1E2430]">
            Static URL safety verification
          </h3>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-[#64748B]">
            Enter a suspicious link above to check it against the CyberShield AI backend
            before opening it. Results display the exact action recommendation, risk level,
            score, and evidence returned by the API.
          </p>

          <ul className="mt-4 grid grid-cols-1 gap-2.5 border-t border-[#EDF0F5] pt-4 sm:grid-cols-2">
            {CHECK_POINTS.map((point) => (
              <li key={point} className="flex items-start gap-2 text-[12.5px] text-[#334155]">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#2E5E96]"
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
