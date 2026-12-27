import { useEffect, useMemo, useRef, useState } from 'react';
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
import DemoBadge from '../components/DemoBadge.jsx';
import { useBackendHealth } from '../hooks/useBackendHealth.js';
import { useLocalSettings } from '../hooks/useLocalSettings.js';
import { DEFAULT_SETTINGS } from '../data/pagesData.js';

const SECTIONS = [
  { id: 'profile', label: 'Profile & Display', icon: User },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'preferences', label: 'Preferences', icon: Sliders },
  { id: 'data', label: 'Data & Environment', icon: Database },
];

function ToggleRow({ id, label, description, checked, onChange }) {
  return (
    <div className="flex items-start justify-between gap-4 py-4">
      <div className="space-y-0.5">
        <label htmlFor={id} className="block text-[13.5px] font-medium text-[#202938]">
          {label}
        </label>
        <p className="text-xs leading-relaxed text-[#697586]">{description}</p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40 ${
          checked
            ? 'border-[#315E91] bg-[#315E91]'
            : 'border-[#C4C1B6] bg-[#ECE9E1]'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-[0_1px_2px_rgba(32,41,56,0.18)] transition-transform ${
            checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
          }`}
        />
      </button>
    </div>
  );
}

export default function SettingsPage() {
  const { status, data, error, apiBaseUrl, refresh } = useBackendHealth();
  const { settings: savedSettings, saveSettings, resetSettings } = useLocalSettings();
  const [activeSection, setActiveSection] = useState('profile');
  const [draft, setDraft] = useState(savedSettings);
  const prevSavedRef = useRef(savedSettings);
  const [validationError, setValidationError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');

  useEffect(() => {
    const prevSaved = prevSavedRef.current;
    prevSavedRef.current = savedSettings;
    setDraft((prevDraft) =>
      JSON.stringify(prevDraft) === JSON.stringify(prevSaved) ? savedSettings : prevDraft
    );
  }, [savedSettings]);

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

    const nextSettings = saveSettings(draft);
    setDraft(nextSettings);
    setValidationError('');
    setSaveMessage('Preferences saved locally in this browser (no backend sync).');
  }

  function handleReset() {
    resetSettings();
    setDraft(DEFAULT_SETTINGS);
    setValidationError('');
    setSaveMessage('Local UI preferences reset to defaults.');
  }

  return (
    <div className="space-y-6">
      <PageHeaderBanner
        icon={Settings}
        title="Settings"
        description="Manage local display preferences and profile labels for this browser. Changes sync across Dashboard, Topbar, and open tabs without backend storage."
        badges={[{ label: 'Local Browser Storage', tone: 'slate' }]}
      />

      <form onSubmit={handleSave} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Section navigation */}
        <aside className="lg:col-span-3">
          <nav
            aria-label="Settings sections"
            className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:space-y-0.5 lg:overflow-visible lg:pb-0"
          >
            {SECTIONS.map((section) => {
              const Icon = section.icon;
              const active = activeSection === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => setActiveSection(section.id)}
                  className={`flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2 text-left text-[13px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40 ${
                    active
                      ? 'bg-[#EEF3F9] text-[#315E91]'
                      : 'text-[#4B5565] hover:bg-[#F3F1EB] hover:text-[#202938]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-[#315E91]' : 'text-[#697586]'}`}
                    strokeWidth={active ? 2 : 1.75}
                    aria-hidden="true"
                  />
                  <span>{section.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Active form panel */}
        <div className="space-y-4 lg:col-span-9">
          {validationError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-md border border-[#EFCACA] bg-[#FDF2F2] px-3.5 py-2.5 text-xs font-medium text-[#A62626]"
            >
              <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{validationError}</span>
            </div>
          )}

          {saveMessage && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-md border border-[#C5E0D0] bg-[#F1F8F4] px-3.5 py-2.5 text-xs font-medium text-[#1D6B48]"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{saveMessage}</span>
            </div>
          )}

          <section className="cs-card overflow-hidden">
            <div className="p-5 sm:p-6">
              {activeSection === 'profile' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEEDE8] pb-4">
                    <div>
                      <h3 className="text-[15px] font-semibold text-[#202938]">
                        Profile &amp; Display
                      </h3>
                      <p className="mt-0.5 text-xs text-[#697586]">
                        Synced across the Dashboard greeting and Topbar profile badge.
                      </p>
                    </div>
                    <DemoBadge label="Local only" tone="slate" />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="display-name"
                        className="block text-[12.5px] font-medium text-[#202938]"
                      >
                        Display Name
                      </label>
                      <input
                        id="display-name"
                        type="text"
                        value={draft.displayName}
                        onChange={(event) => updateField('displayName', event.target.value)}
                        className="cs-input h-9 w-full px-3 text-[13.5px]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="role-label"
                        className="block text-[12.5px] font-medium text-[#202938]"
                      >
                        Role
                      </label>
                      <input
                        id="role-label"
                        type="text"
                        value={draft.roleLabel}
                        onChange={(event) => updateField('roleLabel', event.target.value)}
                        className="cs-input h-9 w-full px-3 text-[13.5px]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="email-placeholder"
                        className="block text-[12.5px] font-medium text-[#202938]"
                      >
                        Email <span className="font-normal text-[#697586]">(placeholder)</span>
                      </label>
                      <input
                        id="email-placeholder"
                        type="email"
                        value={draft.email}
                        onChange={(event) => updateField('email', event.target.value)}
                        className="cs-input h-9 w-full px-3 text-[13.5px]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="timezone"
                        className="block text-[12.5px] font-medium text-[#202938]"
                      >
                        Display Timezone
                      </label>
                      <select
                        id="timezone"
                        value={draft.timezone}
                        onChange={(event) => updateField('timezone', event.target.value)}
                        className="cs-input h-9 w-full px-3 text-[13.5px]"
                      >
                        <option value="UTC">UTC</option>
                        <option value="Asia/Kolkata">IST (Asia/Kolkata)</option>
                        <option value="America/New_York">EST/EDT (America/New_York)</option>
                        <option value="Europe/London">GMT/BST (Europe/London)</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {activeSection === 'notifications' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEEDE8] pb-4">
                    <div>
                      <h3 className="text-[15px] font-semibold text-[#202938]">
                        Notification Preferences
                      </h3>
                      <p className="mt-0.5 text-xs text-[#697586]">
                        Local preview toggles for future alert delivery. No emails or push alerts are sent.
                      </p>
                    </div>
                    <DemoBadge label="Local Controls" tone="blue" />
                  </div>

                  <div className="divide-y divide-[#EEEDE8]">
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
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEEDE8] pb-4">
                    <div>
                      <h3 className="text-[15px] font-semibold text-[#202938]">
                        Dashboard Preferences
                      </h3>
                      <p className="mt-0.5 text-xs text-[#697586]">
                        Configure default layout options stored locally in your browser.
                      </p>
                    </div>
                    <DemoBadge label="Local Controls" tone="blue" />
                  </div>

                  <div className="grid gap-5 sm:grid-cols-2">
                    <div className="space-y-2">
                      <span className="block text-[12.5px] font-medium text-[#202938]">
                        Default Chart Window
                      </span>
                      <div className="inline-flex w-full rounded-md border border-[#E6E5DF] bg-[#F3F1EB] p-0.5">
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
                            className={`flex-1 rounded-[5px] py-1.5 text-xs font-medium transition-colors ${
                              draft.defaultRange === item.key
                                ? 'bg-white text-[#202938] shadow-[0_1px_2px_rgba(32,41,56,0.08)]'
                                : 'text-[#697586] hover:text-[#202938]'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <span className="block text-[12.5px] font-medium text-[#202938]">
                        Table Density Preference
                      </span>
                      <div className="inline-flex w-full rounded-md border border-[#E6E5DF] bg-[#F3F1EB] p-0.5">
                        {['comfortable', 'compact'].map((density) => (
                          <button
                            key={density}
                            type="button"
                            onClick={() => updateField('tableDensity', density)}
                            aria-pressed={draft.tableDensity === density}
                            className={`flex-1 rounded-[5px] py-1.5 text-xs font-medium capitalize transition-colors ${
                              draft.tableDensity === density
                                ? 'bg-white text-[#202938] shadow-[0_1px_2px_rgba(32,41,56,0.08)]'
                                : 'text-[#697586] hover:text-[#202938]'
                            }`}
                          >
                            {density}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="divide-y divide-[#EEEDE8] border-t border-[#EEEDE8]">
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
                      description="Preference flag for minimizing UI transitions."
                      checked={draft.reducedMotion}
                      onChange={(val) => updateField('reducedMotion', val)}
                    />
                  </div>
                </div>
              )}

              {activeSection === 'data' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEEDE8] pb-4">
                    <div>
                      <h3 className="text-[15px] font-semibold text-[#202938]">
                        Data &amp; Environment
                      </h3>
                      <p className="mt-0.5 text-xs text-[#697586]">
                        Live backend connectivity diagnostics and telemetry source transparency.
                      </p>
                    </div>
                    <DemoBadge label="Diagnostics" tone="slate" />
                  </div>

                  <div className="divide-y divide-[#EEEDE8] overflow-hidden rounded-md border border-[#E6E5DF]">
                    <div className="flex flex-col gap-3 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <p className="text-[11px] font-semibold tracking-wide text-[#697586] uppercase">
                          Backend Connection
                        </p>
                        <p
                          className={`text-sm font-semibold ${
                            status === 'online'
                              ? 'text-[#1D6B48]'
                              : status === 'checking'
                                ? 'text-[#8C6214]'
                                : 'text-[#A62626]'
                          }`}
                        >
                          {status === 'online'
                            ? `Connected (v${data?.version || 'unknown'})`
                            : status === 'checking'
                              ? 'Checking /health...'
                              : 'Unavailable'}
                        </p>
                        <p className="break-all font-mono text-[11px] text-[#697586]">
                          {apiBaseUrl}
                        </p>
                        {status === 'online' && data ? (
                          <p className="text-xs text-[#4B5565]">
                            AI provider: {data.ai_provider_configured ? 'Gemini configured' : 'Rule-based fallback'} &middot; OCR: {data.ocr_initialized ? 'Initialized' : 'Lazy-load'}
                          </p>
                        ) : error ? (
                          <p className="text-xs text-[#A62626]">{error}</p>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={refresh}
                        disabled={status === 'checking'}
                        className="cs-btn-secondary h-8 w-fit shrink-0 px-3 text-xs"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${status === 'checking' ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>Check now</span>
                      </button>
                    </div>

                    <div className="bg-[#F8F7F3] p-4 space-y-1">
                      <p className="text-[11px] font-semibold tracking-wide text-[#697586] uppercase">
                        Telemetry Source
                      </p>
                      <p className="text-sm font-semibold text-[#8C6214]">
                        Mixed: Live APIs + Static Demo Data
                      </p>
                      <p className="text-xs leading-relaxed text-[#4B5565]">
                        Message analysis, screenshot OCR, emergency guidance, and incident recovery call the live backend. Dashboard KPIs, charts, alert queues, posture domains, and report entries remain static demo data.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="retention-window"
                      className="block text-[12.5px] font-medium text-[#202938]"
                    >
                      Planned Sample Retention Window
                    </label>
                    <select
                      id="retention-window"
                      value={draft.retentionDays}
                      onChange={(event) => updateField('retentionDays', event.target.value)}
                      className="cs-input h-9 w-full px-3 text-[13.5px] sm:max-w-xs"
                    >
                      <option value="30">30 days (placeholder)</option>
                      <option value="90">90 days (placeholder)</option>
                      <option value="180">180 days (placeholder)</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* Grounded save / reset action bar */}
            <div className="flex flex-col gap-3 border-t border-[#E6E5DF] bg-[#F8F7F3] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p className="text-xs text-[#697586]">
                {isDirty ? (
                  <span className="font-medium text-[#8C6214]">
                    You have unsaved local changes.
                  </span>
                ) : (
                  'All preferences match saved browser state.'
                )}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleReset}
                  className="cs-btn-secondary h-8 px-3 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset defaults</span>
                </button>
                <button
                  type="submit"
                  className="cs-btn-primary h-8 px-3.5 text-xs"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Save locally</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      </form>
    </div>
  );
}
