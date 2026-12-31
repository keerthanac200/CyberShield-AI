import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Lock, RotateCcw, Send } from 'lucide-react';
import { analyzeMessage } from '../services/cybershieldApi.js';
import { VALIDATION_LIMITS } from '../services/apiConstants.js';
import StatePanel from './StatePanel.jsx';
import BrandedLoader from './BrandedLoader.jsx';
import AnalysisResultCard from './AnalysisResultCard.jsx';

const CHECK_POINTS = [
  'Urgent threats, account-suspension scares, or pressure tactics',
  'Suspicious URLs, lookalike domains, and shortened links',
  'Requests for OTPs, PINs, KYC updates, or unexpected payments',
  'Plain-language risk score and practical recommended actions',
];

export default function MessageAnalyzerPanel({
  initialMessage = '',
  onAnalysisComplete = null,
}) {
  const [message, setMessage] = useState(initialMessage);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const abortRef = useRef(null);

  useEffect(() => {
    if (initialMessage) {
      setMessage(initialMessage);
    }
  }, [initialMessage]);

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
      setError('Please paste or type a suspicious message before analyzing.');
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
      const response = await analyzeMessage(message, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setResult(response);
      if (typeof onAnalysisComplete === 'function') {
        onAnalysisComplete(response);
      }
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
    setError(null);
    setResult(null);
    setIsLoading(false);
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Input column */}
      <form onSubmit={handleSubmit} className="cs-card flex flex-col gap-4 p-5 lg:col-span-5">
        <div className="space-y-1">
          <div className="flex items-baseline justify-between gap-2">
            <label
              htmlFor="scam-message-input"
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
            Paste an SMS, WhatsApp text, email body, job offer, or suspicious link to evaluate it.
          </p>
        </div>

        <textarea
          id="scam-message-input"
          rows={8}
          value={message}
          onChange={(event) => {
            setMessage(event.target.value);
            if (error) setError(null);
          }}
          placeholder="Example: Urgent! Your bank account will be blocked today. Click here to verify KYC immediately..."
          aria-describedby={!isLoading && trimmedLength === 0 ? 'scam-message-hint' : undefined}
          className="cs-input w-full flex-1 resize-y px-3.5 py-2.5 text-[13.5px] leading-relaxed"
          disabled={isLoading}
        />

        {!isLoading && trimmedLength === 0 && (
          <p id="scam-message-hint" className="text-xs text-[#64748B]">
            Enter a message above to enable analysis.
          </p>
        )}

        <div className="flex items-start gap-2 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] px-3 py-2 text-[11.5px] leading-relaxed text-[#475569]">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64748B]" aria-hidden="true" />
          <span>
            Privacy reminder: Never paste OTPs, passwords, PINs, CVVs, or card numbers. Submitted text is redacted for known patterns and may be sent to Google Gemini for analysis.{' '}
            <Link
              to="/privacy"
              className="whitespace-nowrap font-medium text-[#2E5E96] underline decoration-[#2E5E96]/40 underline-offset-2 transition-colors hover:text-[#244D7D] focus:outline-none focus-visible:rounded focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30"
            >
              How your data is handled
            </Link>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="submit"
            disabled={isLoading || trimmedLength === 0 || overLimit}
            aria-describedby={!isLoading && trimmedLength === 0 ? 'scam-message-hint' : undefined}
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

      {/* Output column */}
      <div className="lg:col-span-7">
        {isLoading && (
          <BrandedLoader
            variant="panel"
            label="Analyzing message..."
            description="Evaluating text for scam indicators with the CyberShield AI backend. If the server is waking from idle, this may take a few extra seconds."
            className="min-h-[320px]"
          />
        )}

        {!isLoading && error && (
          <StatePanel
            variant="error"
            title="Message analysis failed"
            description={error}
            actionLabel={trimmedLength > 0 && !overLimit ? 'Retry analysis' : undefined}
            onAction={trimmedLength > 0 && !overLimit ? () => handleSubmit() : undefined}
          />
        )}

        {!isLoading && !error && result && <AnalysisResultCard result={result} />}

        {!isLoading && !error && !result && (
          <div className="cs-card flex h-full flex-col justify-center p-6 sm:p-7">
            <p className="text-[11px] font-semibold tracking-[0.05em] text-[#2E5E96] uppercase">
              Ready to Analyze
            </p>
            <h3 className="mt-1.5 text-[17px] font-semibold text-[#1E2430]">
              Plain-language scam assessment
            </h3>
            <p className="mt-1.5 max-w-lg text-[13px] leading-relaxed text-[#64748B]">
              Results appear here once you submit a message. Our analyzer highlights red flags
              clearly so both technical and non-technical users can decide safely.
            </p>

            <ul className="mt-5 space-y-2.5 border-t border-[#EDF0F5] pt-4">
              {CHECK_POINTS.map((point) => (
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
  );
}
