import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Globe,
  Info,
  Languages,
  Lock,
  RotateCcw,
  Send,
} from 'lucide-react';
import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import BackendStatusBadge from '../components/BackendStatusBadge.jsx';
import BrandedLoader from '../components/BrandedLoader.jsx';
import StatePanel from '../components/StatePanel.jsx';
import AnalysisResultCard from '../components/AnalysisResultCard.jsx';
import { analyzeMessage } from '../services/cybershieldApi.js';
import { VALIDATION_LIMITS } from '../services/apiConstants.js';

const LANGUAGE_OPTIONS = [
  { value: '', label: 'Auto-detect language (default)' },
  { value: 'en', label: 'English' },
  { value: 'kn', label: 'Kannada (ಕನ್ನಡ)' },
  { value: 'hi', label: 'Hindi (हिन्दी)' },
  { value: 'ta', label: 'Tamil (தமிழ்)' },
  { value: 'te', label: 'Telugu (తెలుగు)' },
];

const SUPPORTED_LANGUAGES = [
  { name: 'English', script: 'Latin script' },
  { name: 'Kannada', script: 'ಕನ್ನಡ & Romanised (Kanglish)' },
  { name: 'Hindi', script: 'हिन्दी & Romanised (Hinglish)' },
  { name: 'Tamil', script: 'தமிழ் & Romanised (Tanglish)' },
  { name: 'Telugu', script: 'తెలుగు & Romanised (Tenglish)' },
];

const LANGUAGE_NAME_BY_CODE = {
  en: 'English',
  kn: 'Kannada',
  hi: 'Hindi',
  ta: 'Tamil',
  te: 'Telugu',
};

const CAPABILITY_POINTS = [
  'Native scripts and Romanised regional-language messages are accepted',
  'Mixed-language messages (e.g., English + Hindi or Kannada) work automatically',
  'Leave language set to Auto-detect when you are unsure of the language',
  'Results display the actual detected language and risk assessment returned by the backend',
];

function formatLanguageValue(value) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (LANGUAGE_NAME_BY_CODE[lower]) {
    return `${LANGUAGE_NAME_BY_CODE[lower]} (${lower})`;
  }
  return trimmed.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export default function RegionalScamDetectionPage() {
  const [message, setMessage] = useState('');
  const [languageHint, setLanguageHint] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const abortRef = useRef(null);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const charCount = message.length;
  const trimmedLength = message.trim().length;
  const overLimit = charCount > VALIDATION_LIMITS.messageMaxLength;

  async function handleSubmit(event) {
    if (event) event.preventDefault();

    if (trimmedLength < VALIDATION_LIMITS.messageMinLength) {
      setError('Please enter or paste a suspicious message to analyze.');
      setResult(null);
      return;
    }

    if (overLimit) {
      setError(
        `Message exceeds the maximum length of ${VALIDATION_LIMITS.messageMaxLength.toLocaleString()} characters.`
      );
      setResult(null);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    setResult(null);

    try {
      const response = await analyzeMessage(message, {
        languageHint: languageHint || undefined,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setResult(response);
    } catch (err) {
      if (controller.signal.aborted || err?.code === 'aborted') return;
      setError(err?.message || 'Unable to analyze this message right now.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsLoading(false);
    }
  }

  function handleReset() {
    if (abortRef.current) abortRef.current.abort();
    setMessage('');
    setLanguageHint('');
    setError(null);
    setResult(null);
    setIsLoading(false);
  }

  const detectedLanguage =
    result?.detected_language ??
    result?.language_detected ??
    result?.language ??
    null;
  const formattedDetectedLanguage = formatLanguageValue(detectedLanguage);

  return (
    <div className="space-y-6">
      <PageHeaderBanner
        icon={Languages}
        title="Regional Language Scam Detection"
        description="Analyze suspicious messages in English, Kannada, Hindi, Tamil, Telugu, Romanised scripts, or mixed languages using the live CyberShield AI backend."
        badges={[{ label: 'Live API Connected', tone: 'green' }]}
        actions={<BackendStatusBadge showRetry />}
      />

      {/* Supported languages strip */}
      <section
        aria-label="Supported languages"
        className="cs-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-[#1E2430]">
          <Globe className="h-4 w-4 shrink-0 text-[#2E5E96]" aria-hidden="true" />
          <span>Supported Languages &amp; Mixed Scripts</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {SUPPORTED_LANGUAGES.map((lang) => (
            <span
              key={lang.name}
              title={lang.script}
              className="rounded-md border border-[#E5E9F0] bg-[#F8F9FB] px-2.5 py-1 text-[11.5px] font-medium text-[#475569]"
            >
              {lang.name}
            </span>
          ))}
          <span className="rounded-md border border-[#D2E2F2] bg-[#EDF4FB] px-2.5 py-1 text-[11.5px] font-medium text-[#2E5E96]">
            Romanised &amp; Code-Mixed
          </span>
        </div>
      </section>

      {/* Main analyzer grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Input form */}
        <form onSubmit={handleSubmit} className="cs-card flex flex-col gap-4 p-5 lg:col-span-5">
          <div className="space-y-1.5">
            <label
              htmlFor="regional-language-select"
              className="block text-[13px] font-semibold text-[#1E2430]"
            >
              Language (Optional)
            </label>
            <select
              id="regional-language-select"
              value={languageHint}
              onChange={(event) => setLanguageHint(event.target.value)}
              disabled={isLoading}
              className="cs-input h-9 w-full bg-white px-3 text-[13px]"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value || 'auto'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="text-[11.5px] text-[#64748B]">
              {languageHint
                ? `Sending language hint "${languageHint}" to the backend analyzer.`
                : 'No language selected — the backend will auto-detect the language.'}
            </p>
          </div>

          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="regional-message-input"
                className="text-[14px] font-semibold text-[#1E2430]"
              >
                Suspicious Message
              </label>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  overLimit ? 'font-semibold text-[#872B2B]' : 'text-[#64748B]'
                }`}
              >
                {charCount.toLocaleString()} / {VALIDATION_LIMITS.messageMaxLength.toLocaleString()}
              </span>
            </div>
            <p className="text-xs text-[#64748B]">
              Paste text in native script, Romanised regional phrasing, or mixed English and
              regional language.
            </p>
          </div>

          <textarea
            id="regional-message-input"
            rows={8}
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              if (error) setError(null);
            }}
            placeholder="Paste a suspicious SMS, WhatsApp forward, or email in English, Kannada, Hindi, Tamil, Telugu, or Romanised/mixed text..."
            disabled={isLoading}
            className="cs-input w-full flex-1 resize-y px-3.5 py-2.5 text-[13.5px] leading-relaxed"
          />

          <div className="flex items-start gap-2 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] px-3 py-2 text-[11.5px] leading-relaxed text-[#475569]">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64748B]" aria-hidden="true" />
            <span>
              Privacy notice: Do not paste passwords, OTPs, PINs, CVVs, or bank account numbers.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="submit"
              disabled={isLoading || trimmedLength === 0 || overLimit}
              className="cs-btn-primary h-9 px-4 text-[13px]"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isLoading ? 'Analyzing...' : 'Analyze Message'}</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              disabled={isLoading && !message}
              className="cs-btn-secondary h-9 px-3.5 text-[13px]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>
        </form>

        {/* Results column */}
        <div className="space-y-4 lg:col-span-7">
          {isLoading && (
            <BrandedLoader
              variant="panel"
              label="Analyzing multilingual message..."
              description="Detecting language and checking for scam indicators via the CyberShield AI backend."
              className="min-h-[340px]"
            />
          )}

          {!isLoading && error && (
            <StatePanel
              variant="error"
              title="Analysis failed"
              description={error}
              actionLabel={trimmedLength > 0 && !overLimit ? 'Retry analysis' : undefined}
              onAction={trimmedLength > 0 && !overLimit ? () => handleSubmit() : undefined}
            />
          )}

          {!isLoading && !error && result && (
            <>
              <div className="cs-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <div className="flex items-center gap-2 text-xs text-[#475569]">
                  <Languages className="h-4 w-4 shrink-0 text-[#2E5E96]" aria-hidden="true" />
                  <span className="font-semibold text-[#1E2430]">Detected Language:</span>
                  {formattedDetectedLanguage ? (
                    <span className="inline-flex items-center rounded-md border border-[#E4DFF2] bg-[#F4F2FA] px-2 py-0.5 font-medium text-[#564D7C]">
                      {formattedDetectedLanguage}
                    </span>
                  ) : (
                    <span className="text-[#64748B]">Not reported by backend response</span>
                  )}
                </div>

                <span className="inline-flex items-center gap-1 text-[11.5px] text-[#64748B]">
                  <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Mode: {languageHint ? formatLanguageValue(languageHint) : 'Auto-detect'}
                  </span>
                </span>
              </div>

              <AnalysisResultCard result={result} />
            </>
          )}

          {!isLoading && !error && !result && (
            <div className="cs-card flex h-full flex-col justify-center p-6 sm:p-7">
              <p className="text-[11px] font-semibold tracking-[0.05em] text-[#2E5E96] uppercase">
                Ready to Analyze
              </p>
              <h3 className="mt-1.5 text-[17px] font-semibold text-[#1E2430]">
                Multilingual &amp; Romanised scam detection
              </h3>
              <p className="mt-1.5 max-w-lg text-[13px] leading-relaxed text-[#64748B]">
                Paste a suspicious message on the left and optionally pick a language hint.
                Every analysis is performed directly by the CyberShield AI backend API.
              </p>

              <ul className="mt-5 space-y-2.5 border-t border-[#EDF0F5] pt-4">
                {CAPABILITY_POINTS.map((point) => (
                  <li key={point} className="flex items-start gap-2.5 text-[13px] text-[#334155]">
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
      </div>
    </div>
  );
}
