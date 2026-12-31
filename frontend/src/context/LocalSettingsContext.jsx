import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_SETTINGS } from '../data/pagesData.js';

export const SETTINGS_STORAGE_KEY = 'cybershield_stage32_local_settings';

const LEGACY_DEMO_DEFAULTS = {
  displayName: 'Alex',
  roleLabel: 'Demo Analyst',
  email: 'alex.analyst@demo.local',
};

export function normalizeSettings(rawSettings) {
  const source =
    rawSettings && typeof rawSettings === 'object' && !Array.isArray(rawSettings)
      ? rawSettings
      : {};
  const merged = { ...DEFAULT_SETTINGS, ...source };

  const rawDisplayName =
    typeof merged.displayName === 'string' && merged.displayName.trim()
      ? merged.displayName.trim()
      : DEFAULT_SETTINGS.displayName;
  const rawRoleLabel =
    typeof merged.roleLabel === 'string' && merged.roleLabel.trim()
      ? merged.roleLabel.trim()
      : DEFAULT_SETTINGS.roleLabel;
  const rawEmail = typeof merged.email === 'string' ? merged.email.trim() : '';

  const isLegacyDemoProfile =
    rawDisplayName === LEGACY_DEMO_DEFAULTS.displayName &&
    rawRoleLabel === LEGACY_DEMO_DEFAULTS.roleLabel &&
    rawEmail === LEGACY_DEMO_DEFAULTS.email;

  return {
    ...merged,
    displayName: isLegacyDemoProfile ? DEFAULT_SETTINGS.displayName : rawDisplayName,
    roleLabel: isLegacyDemoProfile ? DEFAULT_SETTINGS.roleLabel : rawRoleLabel,
    email: isLegacyDemoProfile ? DEFAULT_SETTINGS.email : rawEmail,
  };
}

export function loadLocalSettings() {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const LocalSettingsContext = createContext(null);

export function LocalSettingsProvider({ children }) {
  const [settings, setSettings] = useState(loadLocalSettings);

  useEffect(() => {
    function handleStorage(event) {
      if (event.key === SETTINGS_STORAGE_KEY || event.key === null) {
        setSettings(loadLocalSettings());
      }
    }

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const saveSettings = useCallback((nextSettings) => {
    const normalized = normalizeSettings(nextSettings);
    setSettings(normalized);
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Safe fallback if browser storage is unavailable
    }
    return normalized;
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    try {
      window.localStorage.removeItem(SETTINGS_STORAGE_KEY);
    } catch {
      // Ignore storage cleanup errors
    }
  }, []);

  const value = useMemo(
    () => ({
      settings,
      saveSettings,
      resetSettings,
    }),
    [settings, saveSettings, resetSettings]
  );

  return (
    <LocalSettingsContext.Provider value={value}>
      {children}
    </LocalSettingsContext.Provider>
  );
}
