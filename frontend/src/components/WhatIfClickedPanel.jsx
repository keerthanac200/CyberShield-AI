import { useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  Ban,
  Camera,
  Info,
  ListChecks,
  Lock,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { submitWhatIfClicked } from '../services/cybershieldApi.js';
import { INCIDENT_TYPES, VALIDATION_LIMITS } from '../services/apiConstants.js';
import StatePanel from './StatePanel.jsx';
import OfficialResourcesList from './OfficialResourcesList.jsx';

const SEVERITY_BADGE_STYLES = {
  critical: 'border-rose-500/40 bg-rose-500/15 text-rose-200',
  high: 'border-orange-500/40 bg-orange-500/15 text-orange-200',
  medium: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
  low: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200',
};

const FLAG_OPTIONS = [
  { key: 'money_lost', label: 'Money was transferred or deducted' },
  { key: 'entered_credentials', label: 'Entered a username, email, or password' },
  { key: 'entered_sensitive_info', label: 'Entered OTP, PIN, ID, or bank/card details' },
  { key: 'downloaded_or_installed_app', label: 'Downloaded a file or installed an app/APK' },
  { key: 'granted_remote_access', label: 'Granted remote access (screen share / control app)' },
];

const INITIAL_FORM = {
  incident_type: '',
  details: '',
  money_lost: false,
  entered_credentials: false,
  entered_sensitive_info: false,
  downloaded_or_installed_app: false,
  granted_remote_access: false,
};

function GuidanceList({ title, items = [], icon: Icon, iconColor, borderClass }) {
  if (!Array.isArray(items) || items.length === 0) return null;

  return (
    <div className={`space-y-3 rounded-xl border bg-navy-900/75 p-4 ${borderClass}`}>
      <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white">
        <Icon className={`h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
        <span>{title}</span>
      </h4>
      <ul className="space-y-2">
        {items.map((item, idx) => (
          <li
            key={`${item}-${idx}`}
            className="flex items-start gap-2 text-xs leading-relaxed text-slate-200"
          >
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-500" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function WhatIfClickedPanel() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const abortRef = useRef(null);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const detailsOverLimit =
    form.details.length > VALIDATION_LIMITS.incidentDetailsMaxLength;

  function updateFlag(key, checked) {
    setForm((prev) => ({ ...prev, [key]: checked }));
  }

  async function handleSubmit(event) {
    if (event) event.preventDefault();

    if (detailsOverLimit) {
      setError(
        `Details cannot exceed ${VALIDATION_LIMITS.incidentDetailsMaxLength.toLocaleString()} characters.`
      );
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    setResult(null);

    const payload = {
      incident_type: form.incident_type || null,
      details: form.details.trim() ? form.details : null,
      money_lost: form.money_lost,
      entered_credentials: form.entered_credentials,
      entered_sensitive_info: form.entered_sensitive_info,
      downloaded_or_installed_app: form.downloaded_or_installed_app,
      granted_remote_access: form.granted_remote_access,
    };

    try {
      const response = await submitWhatIfClicked(payload, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setResult(response);
    } catch (err) {
      if (controller.signal.aborted || err?.code === 'aborted') return;
      setError(err?.message || 'Unable to generate safety steps right now.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsLoading(false);
    }
  }

  function handleReset() {
    if (abortRef.current) abortRef.current.abort();
    setForm(INITIAL_FORM);
    setError(null);
    setResult(null);
    setIsLoading(false);
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="incident-type-select"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                What happened? (Optional)
              </label>
              <select
                id="incident-type-select"
                value={form.incident_type}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, incident_type: event.target.value }))
                }
                disabled={isLoading}
                className="h-10 w-full rounded-xl border border-navy-700 bg-navy-950/85 px-3 text-sm text-slate-100 focus:border-cyan-500/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
              >
                <option value="" className="bg-navy-900">
                  Auto-detect from checkboxes below / unsure
                </option>
                {INCIDENT_TYPES.map((item) => (
                  <option key={item.value} value={item.value} className="bg-navy-900">
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="incident-details-input"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-300"
                >
                  Additional context (Optional)
                </label>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    detailsOverLimit ? 'font-semibold text-rose-300' : 'text-slate-400'
                  }`}
                >
                  {form.details.length} / {VALIDATION_LIMITS.incidentDetailsMaxLength}
                </span>
              </div>
              <textarea
                id="incident-details-input"
                rows={4}
                value={form.details}
                onChange={(event) => {
                  setForm((prev) => ({ ...prev, details: event.target.value }));
                  if (error) setError(null);
                }}
                disabled={isLoading}
                placeholder="Briefly describe what happened (e.g., bank SMS link, fake courier fee)..."
                className="w-full resize-y rounded-xl border border-navy-700 bg-navy-950/85 px-3.5 py-2.5 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
              />
            </div>
          </div>

          <fieldset className="space-y-2.5">
            <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-300">
              Select all that apply
            </legend>
            {FLAG_OPTIONS.map((option) => (
              <label
                key={option.key}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-navy-700/80 bg-navy-950/60 p-3 text-xs text-slate-200 transition-colors hover:border-cyan-500/40"
              >
                <input
                  type="checkbox"
                  checked={form[option.key]}
                  onChange={(event) => updateFlag(option.key, event.target.checked)}
                  disabled={isLoading}
                  className="mt-0.5 h-4 w-4 rounded border-navy-600 bg-navy-900 text-cyan-500 focus:ring-cyan-400"
                />
                <span className="leading-relaxed">{option.label}</span>
              </label>
            ))}
          </fieldset>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/5 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200/90">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
          <span>
            Privacy notice: Do NOT enter passwords, OTPs, PINs, CVVs, or full card
            numbers. Sensitive details are never logged or echoed back by the backend.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={isLoading || detailsOverLimit}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-cyan-500/20 transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            <span>{isLoading ? 'Generating steps...' : 'Get Immediate Action Plan'}</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-navy-600 bg-navy-850 px-3.5 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset form</span>
          </button>
        </div>
      </form>

      {isLoading && (
        <StatePanel
          variant="loading"
          title="Preparing prioritized recovery steps..."
          description="Requesting deterministic safety guidance from CyberShield AI."
          skeletonCount={4}
        />
      )}

      {!isLoading && error && (
        <StatePanel
          variant="error"
          title="Could not load incident guidance"
          description={error}
          actionLabel="Retry request"
          onAction={() => handleSubmit()}
        />
      )}

      {!isLoading && !error && result && (
        <section
          aria-live="polite"
          className="space-y-5 rounded-2xl border border-cyan-500/30 bg-navy-950/75 p-5 shadow-lg shadow-black/20 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-navy-700/70 pb-4">
            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Prioritized Safety Plan
              </p>
              <h3 className="text-base font-semibold text-white">
                Incident:{' '}
                <span className="font-mono text-cyan-300">{result.incident_type}</span>
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {result.severity && (
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                    SEVERITY_BADGE_STYLES[result.severity] || SEVERITY_BADGE_STYLES.medium
                  }`}
                >
                  Severity: {result.severity}
                </span>
              )}
              {result.risk_level && (
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                    SEVERITY_BADGE_STYLES[result.risk_level] || SEVERITY_BADGE_STYLES.medium
                  }`}
                >
                  Risk: {result.risk_level}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <GuidanceList
              title="Immediate Actions"
              items={result.immediate_actions}
              icon={AlertOctagon}
              iconColor="text-rose-400"
              borderClass="border-rose-500/35"
            />
            <GuidanceList
              title="Next Steps"
              items={result.next_steps}
              icon={ListChecks}
              iconColor="text-cyan-400"
              borderClass="border-cyan-500/30"
            />
            <GuidanceList
              title="What NOT to Do"
              items={result.what_not_to_do}
              icon={Ban}
              iconColor="text-amber-400"
              borderClass="border-amber-500/30"
            />
            <GuidanceList
              title="Evidence to Preserve"
              items={result.evidence_to_preserve}
              icon={Camera}
              iconColor="text-emerald-400"
              borderClass="border-emerald-500/30"
            />
          </div>

          <OfficialResourcesList
            resources={result.official_contacts}
            heading="Official Verified Contacts & Portals"
          />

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
      )}
    </div>
  );
}
