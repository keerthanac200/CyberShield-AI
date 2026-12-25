import { useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Database,
  Info,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  Sliders,
  User,
} from 'lucide-react';
import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import SectionCard from '../components/SectionCard.jsx';
import DemoBadge from '../components/DemoBadge.jsx';
import { useBackendHealth } from '../hooks/useBackendHealth.js';
import { DEFAULT_SETTINGS } from '../data/pagesData.js';

const STORAGE_KEY = 'cybershield_stage32_local_settings';

const SECTIONS = [
  { id: 'profile', label: 'Profile & Display', icon: User },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'preferences', label: 'Dashboard Preferences', icon: Sliders },
  { id: 'data', label: 'Data & Environment', icon: Database },
];

function loadInitialSettings() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function ToggleRow({ id, label, description, checked, onChange }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-navy-700/70 bg-navy-950/55 p-4">
      <div className="space-y-1">
        <label htmlFor={id} className="block text-sm font-medium text-slate-100">
          {label}
        </label>
        <p className="text-xs leading-relaxed text-slate-400">{description}</p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
          checked
            ? 'border-cyan-400/50 bg-gradient-to-r from-blue-600 to-cyan-500'
            : 'border-navy-600 bg-navy-800'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export default function SettingsPage() {
  const { status, data, error, apiBaseUrl, refresh } = useBackendHealth();
  const [activeSection, setActiveSection] = useState('profile');
  const [savedSettings, setSavedSettings] = useState(loadInitialSettings);
  const [draft, setDraft] = useState(savedSettings);
  const [validationError, setValidationError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(savedSettings),
    [draft, savedSettings]
  );

  function updateField(key, value) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setSaveMessage('');
    if (key === 'displayName' && value.trim()) {
      setValidationError('');
    }
  }

  function handleSave(event) {
    event.preventDefault();
    if (!draft.displayName.trim()) {
      setValidationError('Display name cannot be empty.');
      setSaveMessage('');
      setActiveSection('profile');
      return;
    }

    setSavedSettings(draft);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // Safe fallback if browser storage is unavailable
    }
    setValidationError('');
    setSaveMessage('Preferences saved locally in this browser (no backend sync).');
  }

  function handleReset() {
    setDraft(DEFAULT_SETTINGS);
    setSavedSettings(DEFAULT_SETTINGS);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage cleanup errors
    }
    setValidationError('');
    setSaveMessage('Local UI preferences reset to defaults.');
  }

  return (
    <div className="space-y-6">
      <PageHeaderBanner
        icon={Settings}
        title="Settings"
        description="Customize local UI preferences for this preview workspace. Changes persist only in your browser and are not synced to any backend server."
        badges={[
          { label: 'Local Browser State Only', tone: 'cyan' },
          { label: 'No Backend Auth / Sync', tone: 'amber' },
        ]}
      />

      <form onSubmit={handleSave} className="grid grid-cols-1 gap-6 lg:grid-cols-4">
        {/* Section navigation */}
        <aside className="lg:col-span-1">
          <nav
            aria-label="Settings sections"
            className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0"
          >
            {SECTIONS.map((section) => {
              const Icon = section.icon;
              const active = activeSection === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => setActiveSection(section.id)}
                  className={`flex shrink-0 items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    active
                      ? 'border-cyan-500/45 bg-gradient-to-r from-blue-600/20 via-cyan-500/12 to-transparent text-white'
                      : 'border-navy-700/70 bg-navy-900/70 text-slate-400 hover:border-navy-600 hover:text-slate-100'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-cyan-400' : 'text-slate-400'}`}
                    aria-hidden="true"
                  />
                  <span>{section.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Active settings section panel */}
        <div className="space-y-5 lg:col-span-3">
          {validationError && (
            <div
              role="alert"
              className="flex items-center gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-200"
            >
              <Info className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{validationError}</span>
            </div>
          )}

          {saveMessage && (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>{saveMessage}</span>
            </div>
          )}

          <SectionCard>
            {activeSection === 'profile' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-700/70 pb-4">
                  <div>
                    <h3 className="text-base font-semibold text-white">
                      Profile &amp; Display
                    </h3>
                    <p className="mt-1 text-xs text-slate-400">
                      Local analyst profile placeholders used for UI preview.
                    </p>
                  </div>
                  <DemoBadge label="Placeholder" tone="slate" />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="display-name"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Display Name
                    </label>
                    <input
                      id="display-name"
                      type="text"
                      value={draft.displayName}
                      onChange={(event) => updateField('displayName', event.target.value)}
                      className="h-10 w-full rounded-lg border border-navy-700 bg-navy-950/80 px-3 text-sm text-slate-100 focus:border-cyan-500/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="role-label"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Role Label (Local)
                    </label>
                    <input
                      id="role-label"
                      type="text"
                      value={draft.roleLabel}
                      onChange={(event) => updateField('roleLabel', event.target.value)}
                      className="h-10 w-full rounded-lg border border-navy-700 bg-navy-950/80 px-3 text-sm text-slate-100 focus:border-cyan-500/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="email-placeholder"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Email (Demo Placeholder)
                    </label>
                    <input
                      id="email-placeholder"
                      type="email"
                      value={draft.email}
                      onChange={(event) => updateField('email', event.target.value)}
                      className="h-10 w-full rounded-lg border border-navy-700 bg-navy-950/80 px-3 text-sm text-slate-100 focus:border-cyan-500/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="timezone"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Display Timezone
                    </label>
                    <select
                      id="timezone"
                      value={draft.timezone}
                      onChange={(event) => updateField('timezone', event.target.value)}
                      className="h-10 w-full rounded-lg border border-navy-700 bg-navy-950/80 px-3 text-sm text-slate-100 focus:border-cyan-500/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                    >
                      <option value="UTC" className="bg-navy-900">UTC</option>
                      <option value="Asia/Kolkata" className="bg-navy-900">IST (Asia/Kolkata)</option>
                      <option value="America/New_York" className="bg-navy-900">EST/EDT (America/New_York)</option>
                      <option value="Europe/London" className="bg-navy-900">GMT/BST (Europe/London)</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {activeSection === 'notifications' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-700/70 pb-4">
                  <div>
                    <h3 className="text-base font-semibold text-white">
                      Notification Preferences
                    </h3>
                    <p className="mt-1 text-xs text-slate-400">
                      Local toggle controls previewing future alert delivery options. No emails or push alerts are sent.
                    </p>
                  </div>
                  <DemoBadge label="Local Controls" tone="cyan" />
                </div>

                <div className="space-y-3">
                  <ToggleRow
                    id="notify-critical"
                    label="Critical severity alerts"
                    description="Highlight critical priority items in the workspace notification queue once connected."
                    checked={draft.notifyCritical}
                    onChange={(val) => updateField('notifyCritical', val)}
                  />
                  <ToggleRow
                    id="notify-digest"
                    label="Daily activity digest"
                    description="Preview preference for a daily summary snapshot of blocked and suspicious events."
                    checked={draft.notifyDigest}
                    onChange={(val) => updateField('notifyDigest', val)}
                  />
                  <ToggleRow
                    id="notify-weekly"
                    label="Weekly executive report notice"
                    description="Indicate preference for reminders when scheduled weekly reports are ready."
                    checked={draft.notifyWeeklyReport}
                    onChange={(val) => updateField('notifyWeeklyReport', val)}
                  />
                  <ToggleRow
                    id="notify-email"
                    label="Email delivery channel"
                    description="Placeholder toggle for routing future alerts to your configured workspace address."
                    checked={draft.notifyEmailPreview}
                    onChange={(val) => updateField('notifyEmailPreview', val)}
                  />
                </div>
              </div>
            )}

            {activeSection === 'preferences' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-700/70 pb-4">
                  <div>
                    <h3 className="text-base font-semibold text-white">
                      Dashboard Preferences
                    </h3>
                    <p className="mt-1 text-xs text-slate-400">
                      Configure default layout preferences stored locally in your browser.
                    </p>
                  </div>
                  <DemoBadge label="Local Controls" tone="cyan" />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <span className="block text-xs font-medium text-slate-300">
                      Default Chart Window
                    </span>
                    <div className="flex gap-2">
                      {[
                        { key: '24h', label: '24H' },
                        { key: '7d', label: '7D' },
                        { key: '30d', label: '30D' },
                      ].map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => updateField('defaultRange', item.key)}
                          aria-pressed={draft.defaultRange === item.key}
                          className={`flex-1 rounded-lg border py-2 text-xs font-semibold transition-colors ${
                            draft.defaultRange === item.key
                              ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                              : 'border-navy-700 bg-navy-950/70 text-slate-400 hover:text-slate-100'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="block text-xs font-medium text-slate-300">
                      Table Density Preference
                    </span>
                    <div className="flex gap-2">
                      {['comfortable', 'compact'].map((density) => (
                        <button
                          key={density}
                          type="button"
                          onClick={() => updateField('tableDensity', density)}
                          aria-pressed={draft.tableDensity === density}
                          className={`flex-1 rounded-lg border py-2 text-xs font-semibold capitalize transition-colors ${
                            draft.tableDensity === density
                              ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                              : 'border-navy-700 bg-navy-950/70 text-slate-400 hover:text-slate-100'
                          }`}
                        >
                          {density}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <ToggleRow
                    id="auto-expand"
                    label="Auto-expand critical alert rows"
                    description="Preference to keep high-priority detail drawers open by default when viewing alert queues."
                    checked={draft.autoExpandCritical}
                    onChange={(val) => updateField('autoExpandCritical', val)}
                  />
                  <ToggleRow
                    id="reduced-motion"
                    label="Prefer reduced motion"
                    description="Preference flag for minimizing subtle hover and drawer transitions."
                    checked={draft.reducedMotion}
                    onChange={(val) => updateField('reducedMotion', val)}
                  />
                </div>
              </div>
            )}

            {activeSection === 'data' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-700/70 pb-4">
                  <div>
                    <h3 className="text-base font-semibold text-white">
                      Data &amp; Environment
                    </h3>
                    <p className="mt-1 text-xs text-slate-400">
                      Live backend connectivity check and demo data transparency summary.
                    </p>
                  </div>
                  <DemoBadge label="Stage 4" tone="cyan" />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-navy-700/70 bg-navy-950/60 p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Backend Connection
                      </p>
                      <button
                        type="button"
                        onClick={refresh}
                        disabled={status === 'checking'}
                        className="inline-flex items-center gap-1 rounded-md border border-navy-600 bg-navy-900 px-2 py-0.5 text-[10px] font-medium text-slate-200 hover:border-cyan-500/50 disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${status === 'checking' ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>Check</span>
                      </button>
                    </div>
                    <p
                      className={`text-sm font-semibold ${
                        status === 'online'
                          ? 'text-emerald-300'
                          : status === 'checking'
                            ? 'text-cyan-300'
                            : 'text-rose-300'
                      }`}
                    >
                      {status === 'online'
                        ? `Connected (v${data?.version || 'unknown'})`
                        : status === 'checking'
                          ? 'Checking /health...'
                          : 'Unavailable'}
                    </p>
                    <p className="break-all font-mono text-[11px] text-slate-400">
                      {apiBaseUrl}
                    </p>
                    {status === 'online' && data ? (
                      <p className="text-xs text-slate-400">
                        AI configured: {data.ai_provider_configured ? 'Yes' : 'No (rule-based fallback)'} &bull; OCR initialized: {data.ocr_initialized ? 'Yes' : 'Lazy'}
                      </p>
                    ) : error ? (
                      <p className="text-xs text-rose-300/90">{error}</p>
                    ) : null}
                  </div>

                  <div className="rounded-xl border border-navy-700/70 bg-navy-950/60 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Dashboard Telemetry Source
                    </p>
                    <p className="mt-1.5 text-sm font-semibold text-amber-300">
                      Static Demo Data
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Dashboard KPIs, charts, alert queues, posture domains, and reports
                      remain static demo entries. Message analysis, screenshot OCR, and
                      emergency assistance call the live backend.
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="retention-window"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Planned Sample Retention Window
                  </label>
                  <select
                    id="retention-window"
                    value={draft.retentionDays}
                    onChange={(event) => updateField('retentionDays', event.target.value)}
                    className="h-10 w-full rounded-lg border border-navy-700 bg-navy-950/80 px-3 text-sm text-slate-100 focus:border-cyan-500/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 sm:max-w-xs"
                  >
                    <option value="30" className="bg-navy-900">30 days (placeholder)</option>
                    <option value="90" className="bg-navy-900">90 days (placeholder)</option>
                    <option value="180" className="bg-navy-900">180 days (placeholder)</option>
                  </select>
                </div>
              </div>
            )}

            {/* Save / Reset action bar */}
            <div className="mt-6 flex flex-col gap-3 border-t border-navy-700/70 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-400">
                {isDirty ? (
                  <span className="font-medium text-amber-300">
                    You have unsaved local changes.
                  </span>
                ) : (
                  'All local preferences match saved browser state.'
                )}
              </p>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-navy-600 bg-navy-850 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset defaults</span>
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-cyan-500/20 transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Save locally</span>
                </button>
              </div>
            </div>
          </SectionCard>
        </div>
      </form>
    </div>
  );
}
