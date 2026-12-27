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
  critical: 'border-[#EFCACA] bg-[#FDF2F2] text-[#A62626]',
  high: 'border-[#F2D2B8] bg-[#FEF5EE] text-[#A84A1A]',
  medium: 'border-[#EAD9AE] bg-[#FCF8EC] text-[#8C6214]',
  low: 'border-[#C9D8E8] bg-[#EEF3F9] text-[#315E91]',
};

const FLAG_OPTIONS = [
  {
    key: 'money_lost',
    label: 'Money was transferred or deducted',
    hint: 'UPI, bank transfer, card charge, or wallet payment',
  },
  {
    key: 'entered_credentials',
    label: 'Entered a username, email, or password',
    hint: 'Submitted login details on a suspicious webpage',
  },
  {
    key: 'entered_sensitive_info',
    label: 'Shared OTP, PIN, ID, or bank/card details',
    hint: 'One-time codes, Aadhaar/PAN, CVV, or account number',
  },
  {
    key: 'downloaded_or_installed_app',
    label: 'Downloaded a file or installed an app/APK',
    hint: 'Unknown attachment, installer, or unofficial app',
  },
  {
    key: 'granted_remote_access',
    label: 'Granted remote access to my device',
    hint: 'Screen-sharing or remote control app session',
  },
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

function GuidanceSection({
  title,
  items = [],
  icon: Icon,
  headerColor,
  borderClass,
  bgClass = 'bg-white',
  numbered = false,
}) {
  if (!Array.isArray(items) || items.length === 0) return null;

  return (
    <div className={`space-y-3 rounded-md border p-4 ${borderClass} ${bgClass}`}>
      <h4 className={`flex items-center gap-2 text-xs font-semibold tracking-wide uppercase ${headerColor}`}>
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{title}</span>
      </h4>
      {numbered ? (
        <ol className="space-y-2.5">
          {items.map((item, idx) => (
            <li
              key={`${item}-${idx}`}
              className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[#202938]"
            >
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] bg-[#EFCACA]/50 font-mono text-[11px] font-semibold text-[#A62626]">
                {idx + 1}
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ol>
      ) : (
        <ul className="space-y-2">
          {items.map((item, idx) => (
            <li
              key={`${item}-${idx}`}
              className="flex items-start gap-2 text-[13px] leading-relaxed text-[#202938]"
            >
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#697586]" aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}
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
      <form onSubmit={handleSubmit} className="cs-card space-y-6 p-5 sm:p-6">
        <div className="border-b border-[#EEEDE8] pb-4">
          <h3 className="text-[15px] font-semibold text-[#202938]">
            Tell us what happened
          </h3>
          <p className="mt-1 text-[13px] text-[#697586]">
            Select the closest option and check everything that applies. We will generate a
            calm, prioritized set of recovery steps.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Incident type & context */}
          <div className="space-y-5 lg:col-span-5">
            <div className="space-y-1.5">
              <label
                htmlFor="incident-type-select"
                className="block text-[13px] font-medium text-[#202938]"
              >
                1. Primary incident <span className="font-normal text-[#697586]">(optional)</span>
              </label>
              <select
                id="incident-type-select"
                value={form.incident_type}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, incident_type: event.target.value }))
                }
                disabled={isLoading}
                className="cs-input h-10 w-full px-3 text-[13.5px]"
              >
                <option value="">Auto-detect from checkboxes / Not sure</option>
                {INCIDENT_TYPES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="incident-details-input"
                  className="block text-[13px] font-medium text-[#202938]"
                >
                  2. Brief context <span className="font-normal text-[#697586]">(optional)</span>
                </label>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    detailsOverLimit ? 'font-semibold text-[#A62626]' : 'text-[#697586]'
                  }`}
                >
                  {form.details.length} / {VALIDATION_LIMITS.incidentDetailsMaxLength}
                </span>
              </div>
              <textarea
                id="incident-details-input"
                rows={5}
                value={form.details}
                onChange={(event) => {
                  setForm((prev) => ({ ...prev, details: event.target.value }));
                  if (error) setError(null);
                }}
                disabled={isLoading}
                placeholder="Example: Clicked a fake courier fee SMS link about 10 minutes ago..."
                className="cs-input w-full resize-y px-3.5 py-2.5 text-[13.5px] leading-relaxed"
              />
            </div>
          </div>

          {/* Right: Checkboxes */}
          <fieldset className="space-y-2.5 lg:col-span-7">
            <legend className="mb-1 text-[13px] font-medium text-[#202938]">
              3. Select all that apply
            </legend>
            <div className="space-y-2">
              {FLAG_OPTIONS.map((option) => {
                const checked = form[option.key];
                return (
                  <label
                    key={option.key}
                    className={`flex cursor-pointer items-start gap-3 rounded-md border px-3.5 py-3 transition-colors ${
                      checked
                        ? 'border-[#315E91] bg-[#EEF3F9]'
                        : 'border-[#E6E5DF] bg-[#F8F7F3]/70 hover:border-[#D4D2C9] hover:bg-[#F3F1EB]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) => updateFlag(option.key, event.target.checked)}
                      disabled={isLoading}
                      className="mt-0.5 h-4 w-4 rounded border-[#C4C1B6] text-[#315E91] accent-[#315E91] focus:ring-[#315E91]"
                    />
                    <div className="space-y-0.5">
                      <span className="block text-[13px] font-medium text-[#202938]">
                        {option.label}
                      </span>
                      <span className="block text-xs text-[#697586]">{option.hint}</span>
                    </div>
                  </label>
                );
              })}
            </div>
          </fieldset>
        </div>

        <div className="flex items-start gap-2 rounded-md border border-[#EAD9AE] bg-[#FCF8EC] px-3.5 py-2.5 text-xs leading-relaxed text-[#6B4A0E]">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8C6214]" aria-hidden="true" />
          <span>
            Privacy notice: Do NOT enter passwords, OTPs, PINs, CVVs, or full card numbers.
            Sensitive details are never logged or echoed back by the backend.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 border-t border-[#EEEDE8] pt-4">
          <button
            type="submit"
            disabled={isLoading || detailsOverLimit}
            className="cs-btn-primary h-9 px-4 text-[13px]"
          >
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            <span>{isLoading ? 'Preparing action plan...' : 'Get Immediate Action Plan'}</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            disabled={isLoading}
            className="cs-btn-secondary h-9 px-3 text-[13px]"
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
          description="Requesting structured safety guidance from the CyberShield AI backend."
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
        <section aria-live="polite" className="cs-card space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEEDE8] pb-4">
            <div className="space-y-1">
              <p className="text-[11px] font-semibold tracking-wide text-[#315E91] uppercase">
                Your Action Plan
              </p>
              <h3 className="text-lg font-semibold text-[#202938]">
                Incident:{' '}
                <span className="font-mono text-base font-medium text-[#315E91]">
                  {result.incident_type}
                </span>
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {result.severity && (
                <span
                  className={`inline-flex items-center rounded-[4px] border px-2 py-0.5 text-xs font-medium capitalize ${
                    SEVERITY_BADGE_STYLES[result.severity] || SEVERITY_BADGE_STYLES.medium
                  }`}
                >
                  Severity: {result.severity}
                </span>
              )}
              {result.risk_level && (
                <span
                  className={`inline-flex items-center rounded-[4px] border px-2 py-0.5 text-xs font-medium capitalize ${
                    SEVERITY_BADGE_STYLES[result.risk_level] || SEVERITY_BADGE_STYLES.medium
                  }`}
                >
                  Risk: {result.risk_level}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <GuidanceSection
              title="Immediate Actions"
              items={result.immediate_actions}
              icon={AlertOctagon}
              headerColor="text-[#A62626]"
              borderClass="border-[#EFCACA]"
              bgClass="bg-[#FDF2F2]/60"
              numbered
            />
            <GuidanceSection
              title="Next Steps"
              items={result.next_steps}
              icon={ListChecks}
              headerColor="text-[#315E91]"
              borderClass="border-[#C9D8E8]"
              bgClass="bg-[#EEF3F9]/55"
            />
            <GuidanceSection
              title="What NOT to Do"
              items={result.what_not_to_do}
              icon={Ban}
              headerColor="text-[#8C6214]"
              borderClass="border-[#EAD9AE]"
              bgClass="bg-[#FCF8EC]/70"
            />
            <GuidanceSection
              title="Evidence to Preserve"
              items={result.evidence_to_preserve}
              icon={Camera}
              headerColor="text-[#1D6B48]"
              borderClass="border-[#C5E0D0]"
              bgClass="bg-[#F1F8F4]/70"
            />
          </div>

          <OfficialResourcesList
            resources={result.official_contacts}
            heading="Official Verified Contacts & Portals"
          />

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
      )}
    </div>
  );
}
