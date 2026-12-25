import { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getApiBaseUrl } from '../services/apiClient.js';
import { checkHealth } from '../services/cybershieldApi.js';

export const BackendStatusContext = createContext(null);

export function BackendStatusProvider({ children }) {
  const [status, setStatus] = useState('checking'); // 'checking' | 'online' | 'offline'
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [lastChecked, setLastChecked] = useState(null);
  const activeControllerRef = useRef(null);

  const apiBaseUrl = getApiBaseUrl();

  const refresh = useCallback(async () => {
    if (activeControllerRef.current) {
      activeControllerRef.current.abort();
    }
    const controller = new AbortController();
    activeControllerRef.current = controller;

    setStatus('checking');
    setError(null);

    try {
      const response = await checkHealth({ signal: controller.signal });
      if (controller.signal.aborted) return;

      setData(response);
      setStatus(response?.status === 'ok' ? 'online' : 'offline');
      setError(
        response?.status === 'ok'
          ? null
          : 'Health endpoint responded with an unexpected status.'
      );
      setLastChecked(new Date());
    } catch (err) {
      if (controller.signal.aborted || err?.code === 'aborted') return;
      setData(null);
      setStatus('offline');
      setError(err?.message || 'Unable to verify backend status.');
      setLastChecked(new Date());
    } finally {
      if (activeControllerRef.current === controller) {
        activeControllerRef.current = null;
      }
    }
  }, []);

  useEffect(() => {
    refresh();
    return () => {
      if (activeControllerRef.current) {
        activeControllerRef.current.abort();
      }
    };
  }, [refresh]);

  const value = useMemo(
    () => ({
      status,
      data,
      error,
      lastChecked,
      apiBaseUrl,
      refresh,
    }),
    [status, data, error, lastChecked, apiBaseUrl, refresh]
  );

  return (
    <BackendStatusContext.Provider value={value}>
      {children}
    </BackendStatusContext.Provider>
  );
}
