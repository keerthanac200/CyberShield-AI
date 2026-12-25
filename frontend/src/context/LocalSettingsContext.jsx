import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_SETTINGS } from '../data/pagesData.js';

export const SETTINGS_STORAGE_KEY = 'cybershield_stage32_local_settings';

export function normalizeSettings(rawSettings) {
  const source =
    rawSettings && typeof rawSettings === 'object' && !Array.isArray(rawSettings)
      ? rawSettings
      : {};
  const merged = { ...DEFAULT_SETTINGS, ...source };

  const displayName =
    typeof merged.displayName === 'string' && merged.displayName.trim()
      ? merged.displayName.trim()
      : DEFAULT_SETTINGS.displayName;

  const roleLabel =
    typeof merged.roleLabel === 'string' && merged.roleLabel.trim()
      ? merged.roleLabel.trim()
      : DEFAULT_SETTINGS.roleLabel;

  return {
    ...merged,
    displayName,
    roleLabel,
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
