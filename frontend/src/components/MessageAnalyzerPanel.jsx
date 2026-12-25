import { useEffect, useRef, useState } from 'react';
import { Lock, MessageSquareWarning, RotateCcw, Send } from 'lucide-react';
import { analyzeMessage } from '../services/cybershieldApi.js';
import { VALIDATION_LIMITS } from '../services/apiConstants.js';
import StatePanel from './StatePanel.jsx';
import AnalysisResultCard from './AnalysisResultCard.jsx';

export default function MessageAnalyzerPanel({ initialMessage = '' }) {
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
    <div className="space-y-5">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="scam-message-input"
              className="flex items-center gap-2 text-sm font-semibold text-white"
            >
              <MessageSquareWarning
                className="h-4 w-4 text-cyan-400"
                aria-hidden="true"
              />
              <span>Suspicious Message Text</span>
            </label>
            <span
              className={`font-mono text-xs tabular-nums ${
                overLimit ? 'font-semibold text-rose-300' : 'text-slate-400'
              }`}
            >
              {charCount.toLocaleString()} /{' '}
              {VALIDATION_LIMITS.messageMaxLength.toLocaleString()}
            </span>
          </div>

          <textarea
            id="scam-message-input"
            rows={5}
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              if (error) setError(null);
            }}
            placeholder="Paste an SMS, WhatsApp message, email body, job offer, or suspicious URL here..."
            className="w-full resize-y rounded-xl border border-navy-700 bg-navy-950/85 px-4 py-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
            disabled={isLoading}
          />
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/5 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200/90">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
          <span>
            Privacy notice: Never paste passwords, OTPs, PINs, CVVs, or full card
            numbers into this analyzer.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={isLoading || trimmedLength === 0 || overLimit}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-cyan-500/20 transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>{isLoading ? 'Analyzing...' : 'Analyze Message'}</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            disabled={isLoading && !message}
            className="inline-flex items-center gap-1.5 rounded-xl border border-navy-600 bg-navy-850 px-3.5 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>
      </form>

      {isLoading && (
        <StatePanel
          variant="loading"
          title="Analyzing message for scam indicators..."
          description="Calling the CyberShield AI backend. If the server is waking up from idle, this may take a few extra seconds."
          skeletonCount={3}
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
    </div>
  );
}
