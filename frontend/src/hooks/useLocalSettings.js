import { useContext } from 'react';
import { LocalSettingsContext } from '../context/LocalSettingsContext.jsx';

export function useLocalSettings() {
  const ctx = useContext(LocalSettingsContext);
  if (!ctx) {
    throw new Error('useLocalSettings must be used within a LocalSettingsProvider.');
  }
  return ctx;
}
