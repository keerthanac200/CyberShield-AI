import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  Database,
  Info,
  LogOut,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Sliders,
  User,
} from 'lucide-react';
import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import DemoBadge from '../components/DemoBadge.jsx';
import { useBackendHealth } from '../hooks/useBackendHealth.js';
import { useLocalSettings } from '../hooks/useLocalSettings.js';
import { hasActiveSession, logout } from '../services/authService.js';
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
        <label htmlFor={id} className="block text-[13.5px] font-medium text-[#1E2430]">
          {label}
        </label>
        <p className="text-xs leading-relaxed text-[#64748B]">{description}</p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30 ${
          checked
            ? 'border-[#2E5E96] bg-[#2E5E96]'
            : 'border-[#CBD3DE] bg-[#E5E9F0]'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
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
  const [sessionActive, setSessionActive] = useState(() => hasActiveSession());
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutMessage, setLogoutMessage] = useState('');

  useEffect(() => {
    if (activeSection === 'data') {
      setSessionActive(hasActiveSession());
    }
  }, [activeSection]);

  async function handleLogout() {
    setIsLoggingOut(true);
    setLogoutMessage('');
    try {
      await logout();
      setLogoutMessage('Session ended and in-memory tokens cleared.');
    } catch {
      setLogoutMessage('In-memory session tokens were cleared locally. Server logout could not be confirmed.');
    } finally {
      setSessionActive(hasActiveSession());
      setIsLoggingOut(false);
    }
  }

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
        <aside className="lg:col-span-3">
          <nav
            aria-label="Settings sections"
            className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:space-y-0.5 lg:overflow-visible lg:pb-0"
          >
            {SECTIONS.map((section) => {
              const Icon = section.icon;
              const active = activeSection === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => setActiveSection(section.id)}
                  className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30 ${
                    active
                      ? 'bg-[#EDF4FB] text-[#2E5E96]'
                      : 'text-[#475569] hover:bg-[#F3F5F8] hover:text-[#1E2430]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-[#2E5E96]' : 'text-[#64748B]'}`}
                    strokeWidth={active ? 2 : 1.75}
                    aria-hidden="true"
                  />
                  <span>{section.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="space-y-4 lg:col-span-9">
          {validationError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-[#E6C2C2] bg-[#FAEDED] px-3.5 py-2.5 text-xs font-medium text-[#872B2B]"
            >
              <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{validationError}</span>
            </div>
          )}

          {saveMessage && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-[#CBE3D7] bg-[#F0F7F4] px-3.5 py-2.5 text-xs font-medium text-[#246348]"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{saveMessage}</span>
            </div>
          )}

          <section className="cs-card overflow-hidden">
            <div className="p-5 sm:p-6">
              {activeSection === 'profile' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF0F5] pb-4">
                    <div>
                      <h3 className="text-[15px] font-semibold text-[#1E2430]">
                        Profile &amp; Display
                      </h3>
                      <p className="mt-0.5 text-xs text-[#64748B]">
                        Synced across the Dashboard greeting and Topbar profile badge.
                      </p>
                    </div>
                    <DemoBadge label="Local only" tone="slate" />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="display-name"
                        className="block text-[12.5px] font-medium text-[#1E2430]"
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
                        className="block text-[12.5px] font-medium text-[#1E2430]"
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
                        className="block text-[12.5px] font-medium text-[#1E2430]"
                      >
                        Email <span className="font-normal text-[#64748B]">(optional)</span>
                      </label>
                      <input
                        id="email-placeholder"
                        type="email"
                        value={draft.email}
                        placeholder="Optional — not sent to backend"
                        onChange={(event) => updateField('email', event.target.value)}
                        className="cs-input h-9 w-full px-3 text-[13.5px]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="timezone"
                        className="block text-[12.5px] font-medium text-[#1E2430]"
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
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF0F5] pb-4">
                    <div>
                      <h3 className="text-[15px] font-semibold text-[#1E2430]">
                        Notification Preferences
                      </h3>
                      <p className="mt-0.5 text-xs text-[#64748B]">
                        Local preview toggles for future alert delivery. No emails or push alerts are sent.
                      </p>
                    </div>
                    <DemoBadge label="Local Controls" tone="blue" />
                  </div>

                  <div className="divide-y divide-[#EDF0F5]">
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
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF0F5] pb-4">
                    <div>
                      <h3 className="text-[15px] font-semibold text-[#1E2430]">
                        Dashboard Preferences
                      </h3>
                      <p className="mt-0.5 text-xs text-[#64748B]">
                        Configure default layout options stored locally in your browser.
                      </p>
                    </div>
                    <DemoBadge label="Local Controls" tone="blue" />
                  </div>

                  <div className="grid gap-5 sm:grid-cols-2">
                    <div className="space-y-2">
                      <span className="block text-[12.5px] font-medium text-[#1E2430]">
                        Default Chart Window
                      </span>
                      <div className="inline-flex w-full rounded-lg border border-[#E5E9F0] bg-[#F3F5F8] p-0.5">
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
                            className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                              draft.defaultRange === item.key
                                ? 'bg-white text-[#1E2430] shadow-xs'
                                : 'text-[#64748B] hover:text-[#1E2430]'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <span className="block text-[12.5px] font-medium text-[#1E2430]">
                        Table Density Preference
                      </span>
                      <div className="inline-flex w-full rounded-lg border border-[#E5E9F0] bg-[#F3F5F8] p-0.5">
                        {['comfortable', 'compact'].map((density) => (
                          <button
                            key={density}
                            type="button"
                            onClick={() => updateField('tableDensity', density)}
                            aria-pressed={draft.tableDensity === density}
                            className={`flex-1 rounded-md py-1.5 text-xs font-medium capitalize transition-colors ${
                              draft.tableDensity === density
                                ? 'bg-white text-[#1E2430] shadow-xs'
                                : 'text-[#64748B] hover:text-[#1E2430]'
                            }`}
                          >
                            {density}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="divide-y divide-[#EDF0F5] border-t border-[#EDF0F5]">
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
                      description="Minimize UI animations and transitions across the workspace."
                      checked={draft.reducedMotion}
                      onChange={(val) => updateField('reducedMotion', val)}
                    />
                  </div>
                </div>
              )}

              {activeSection === 'data' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF0F5] pb-4">
                    <div>
                      <h3 className="text-[15px] font-semibold text-[#1E2430]">
                        Data &amp; Environment
                      </h3>
                      <p className="mt-0.5 text-xs text-[#64748B]">
                        Live backend connectivity diagnostics and API status transparency.
                      </p>
                    </div>
                    <DemoBadge label="Diagnostics" tone="slate" />
                  </div>

                  <div className="divide-y divide-[#EDF0F5] overflow-hidden rounded-lg border border-[#E5E9F0]">
                    <div className="flex flex-col gap-3 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <p className="text-[11px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                          Backend Connection
                        </p>
                        <p
                          className={`text-sm font-semibold ${
                            status === 'online'
                              ? 'text-[#246348]'
                              : status === 'checking'
                                ? 'text-[#826016]'
                                : 'text-[#872B2B]'
                          }`}
                        >
                          {status === 'online'
                            ? `Connected (v${data?.version || 'unknown'})`
                            : status === 'checking'
                              ? 'Checking /health...'
                              : 'Unavailable'}
                        </p>
                        <p className="break-all font-mono text-[11px] text-[#64748B]">
                          {apiBaseUrl}
                        </p>
                        {status === 'online' && data ? (
                          <p className="text-xs text-[#475569]">
                            AI provider: {data.ai_provider_configured ? 'Gemini configured' : 'Rule-based fallback'} &middot; OCR: {data.ocr_initialized ? 'Initialized' : 'Lazy-load'}
                          </p>
                        ) : error ? (
                          <p className="text-xs text-[#872B2B]">{error}</p>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={refresh}
                        disabled={status === 'checking'}
                        className="cs-btn-secondary h-8.5 w-fit shrink-0 px-3.5 text-xs"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${status === 'checking' ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>Check now</span>
                      </button>
                    </div>

                    <div className="flex flex-col gap-3 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <p className="text-[11px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                          Report Session
                        </p>
                        <p className="text-sm font-semibold text-[#1E2430]">
                          {sessionActive ? 'Active in-memory session' : 'No active session'}
                        </p>
                        <p className="text-xs leading-relaxed text-[#475569]">
                          Sessions are created lazily when accessing saved reports. Logging out revokes the current refresh token and clears in-memory credentials.
                        </p>
                        {logoutMessage && (
                          <p role="status" className="text-xs font-medium text-[#246348]">
                            {logoutMessage}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={handleLogout}
                        disabled={isLoggingOut || !sessionActive}
                        className="cs-btn-secondary h-8.5 w-fit shrink-0 px-3.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isLoggingOut ? 'Ending session...' : 'Log out session'}</span>
                      </button>
                    </div>

                    <div className="space-y-1 bg-[#F8F9FB] p-4">
                      <p className="text-[11px] font-semibold tracking-[0.05em] text-[#64748B] uppercase">
                        Telemetry Source
                      </p>
                      <p className="text-sm font-semibold text-[#2E5E96]">
                        Live Backend APIs Connected
                      </p>
                      <p className="text-xs leading-relaxed text-[#475569]">
                        Dashboard status, recent reports, Message Analysis, Screenshot OCR, URL Analysis, Reports management, Emergency Guidance, and Incident Recovery connect directly to the live backend. Threat Detection displays an empty state until live detection records are available.
                      </p>
                    </div>
                  </div>

                  <Link
                    to="/privacy"
                    className="group flex items-center justify-between gap-4 rounded-lg border border-[#E5E9F0] bg-white p-4 transition-colors hover:border-[#D2E2F2] hover:bg-[#EDF4FB]/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]">
                        <ShieldCheck className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-[#1E2430]">
                          Privacy Centre
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#64748B]">
                          Learn how CyberShield AI handles submitted data, AI analysis, and saved reports.
                        </p>
                      </div>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-[#64748B] transition-transform group-hover:translate-x-0.5 group-hover:text-[#2E5E96]"
                      aria-hidden="true"
                    />
                  </Link>

                  <div
                    role="note"
                    className="flex items-start gap-2.5 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-4"
                  >
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#64748B]" aria-hidden="true" />
                    <div className="space-y-1">
                      <p className="text-[12.5px] font-medium text-[#1E2430]">
                        Report Retention
                      </p>
                      <p className="text-xs leading-relaxed text-[#475569]">
                        Automatic report expiry is controlled server-side by REPORT_RETENTION_DAYS (disabled by default when set to 0). Contact the project team or delete your reports manually below.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3 border-t border-[#E5E9F0] bg-[#F8F9FB] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p className="text-xs text-[#64748B]">
                {isDirty ? (
                  <span className="font-medium text-[#826016]">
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
                  className="cs-btn-secondary h-8.5 px-3.5 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset defaults</span>
                </button>
                <button type="submit" className="cs-btn-primary h-8.5 px-4 text-xs">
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
