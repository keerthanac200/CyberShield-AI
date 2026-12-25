import { useContext } from 'react';
import { BackendStatusContext } from '../context/BackendStatusContext.jsx';

export function useBackendHealth() {
  const ctx = useContext(BackendStatusContext);
  if (!ctx) {
    throw new Error('useBackendHealth must be used within a BackendStatusProvider.');
  }
  return ctx;
}
