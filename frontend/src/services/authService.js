
import { DEFAULT_API_BASE_URL } from './apiConstants.js';

const REFRESH_BUFFER_MS = 30_000;
const AUTH_TIMEOUT_MS = 15_000;
const LEGACY_CLIENT_ID_KEY = 'cybershield_client_id';

let session = {
  installationId: null,
  accessToken: null,
  refreshToken: null,
  accessExpiresAt: 0,
};

let sessionGeneration = 0;
let sessionPromise = null;
let refreshPromise = null;

function removeLegacyClientId() {
  try {
    globalThis.localStorage?.removeItem(LEGACY_CLIENT_ID_KEY);
  } catch {
    // Ignore storage access errors in private/restricted environments.
  }
}

removeLegacyClientId();

function getAuthUrl(path) {
  const configured = import.meta.env?.VITE_API_BASE_URL;

  const base =
    typeof configured === 'string' && configured.trim()
      ? configured.trim()
      : DEFAULT_API_BASE_URL;

  return `${base.replace(/\/+$/, '')}${path}`;
}

function clearSession() {
  session = {
    installationId: null,
    accessToken: null,
    refreshToken: null,
    accessExpiresAt: 0,
  };
}

function invalidateSession() {
  sessionGeneration += 1;
  clearSession();
  sessionPromise = null;
  refreshPromise = null;
}

function createSessionInvalidatedError() {
  const error = new Error('Session was invalidated before authentication completed.');
  error.code = 'aborted';
  return error;
}

async function authRequest(path, { allowEmptyResponse = false, ...options } = {}) {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(
    () => controller.abort(),
    AUTH_TIMEOUT_MS
  );

  try {
    const response = await fetch(getAuthUrl(path), {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(options.headers || {}),
      },
    });

    let data = null;

    if (response.status !== 204) {
      try {
        data = await response.json();
      } catch {
        data = null;
      }
    }

    if (!response.ok) {
      const detail =
        typeof data?.detail === 'string' && data.detail.trim()
          ? data.detail.trim()
          : `Authentication request failed (${response.status}).`;
      const error = new Error(detail);

      error.status = response.status;
      error.code = 'http';
      throw error;
    }

    if (allowEmptyResponse && (response.status === 204 || data === null)) {
      return data;
    }

    if (!data || typeof data !== 'object') {
      const error = new Error('The authentication server returned an invalid response.');
      error.code = 'parse';
      throw error;
    }

    return data;
  } catch (error) {
    if (error?.name === 'AbortError') {
      const timeoutError = new Error(
        'Authentication request timed out. Please try again.'
      );
      timeoutError.code = 'timeout';
      throw timeoutError;
    }

    if (!error?.code) {
      error.code = 'network';
    }

    throw error;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function saveSession(data, expectedGeneration) {
  if (expectedGeneration !== sessionGeneration) {
    throw createSessionInvalidatedError();
  }

  if (
    typeof data.access_token !== 'string' ||
    !data.access_token.trim() ||
    typeof data.refresh_token !== 'string' ||
    !data.refresh_token.trim() ||
    typeof data.installation_id !== 'string' ||
    !data.installation_id.trim() ||
    typeof data.expires_in !== 'number' ||
    !Number.isFinite(data.expires_in) ||
    data.expires_in <= 0
  ) {
    const error = new Error('The authentication server returned incomplete session data.');
    error.code = 'parse';
    throw error;
  }

  session = {
    installationId: data.installation_id,
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    accessExpiresAt: Date.now() + data.expires_in * 1000,
  };

  return session.accessToken;
}

export async function createSession() {
  if (session.accessToken && session.accessExpiresAt > Date.now()) {
    return session.accessToken;
  }

  if (sessionPromise) {
    return sessionPromise;
  }

  const generation = sessionGeneration;
  const currentPromise = (async () => {
    const data = await authRequest('/api/v1/auth/session', {
      method: 'POST',
    });

    return saveSession(data, generation);
  })();

  sessionPromise = currentPromise;

  try {
    return await currentPromise;
  } finally {
    if (sessionPromise === currentPromise) {
      sessionPromise = null;
    }
  }
}

export async function refreshSession(options = {}) {
  const { failedAccessToken } = options;

  if (refreshPromise) {
    return refreshPromise;
  }

  if (
    failedAccessToken &&
    session.accessToken &&
    session.accessToken !== failedAccessToken &&
    session.accessExpiresAt > Date.now()
  ) {
    return session.accessToken;
  }

  if (!session.refreshToken) {
    clearSession();
    const error = new Error('No refresh token is available. A new session is required.');
    error.code = 'no_refresh_token';
    throw error;
  }

  const generation = sessionGeneration;
  const currentRefreshToken = session.refreshToken;

  const currentPromise = (async () => {
    try {
      const data = await authRequest('/api/v1/auth/refresh', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          refresh_token: currentRefreshToken,
        }),
      });

      return saveSession(data, generation);
    } catch (error) {
      if (
        generation === sessionGeneration &&
        (error.status === 401 || error.status === 403)
      ) {
        clearSession();
      }

      throw error;
    }
  })();

  refreshPromise = currentPromise;

  try {
    return await currentPromise;
  } finally {
    if (refreshPromise === currentPromise) {
      refreshPromise = null;
    }
  }
}

export async function getValidAccessToken() {
  if (!session.accessToken) {
    return createSession();
  }

  const expiresSoon =
    session.accessExpiresAt <= Date.now() + REFRESH_BUFFER_MS;

  if (!expiresSoon) {
    return session.accessToken;
  }

  try {
    return await refreshSession();
  } catch (error) {
    if (
      session.accessToken &&
      session.accessExpiresAt > Date.now()
    ) {
      return session.accessToken;
    }

    throw error;
  }
}

/**
 * Return a valid access token if a session already exists, refreshing if needed.
 * Never creates a new session. Returns null when no usable session is available.
 */
export async function getExistingAccessToken() {
  if (!session.accessToken && !session.refreshToken) {
    return null;
  }

  const expiresSoon =
    !session.accessToken ||
    session.accessExpiresAt <= Date.now() + REFRESH_BUFFER_MS;

  if (!expiresSoon) {
    return session.accessToken;
  }

  if (!session.refreshToken) {
    return session.accessToken && session.accessExpiresAt > Date.now()
      ? session.accessToken
      : null;
  }

  try {
    return await refreshSession();
  } catch {
    if (session.accessToken && session.accessExpiresAt > Date.now()) {
      return session.accessToken;
    }

    return null;
  }
}

export async function logout() {
  const accessToken = session.accessToken;
  const refreshToken = session.refreshToken;

  // Invalidate immediately so any in-flight createSession/refreshSession
  // cannot restore credentials after logout begins.
  invalidateSession();

  if (refreshToken) {
    await authRequest('/api/v1/auth/logout', {
      method: 'POST',
      allowEmptyResponse: true,
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken
          ? { Authorization: `Bearer ${accessToken}` }
          : {}),
      },
      body: JSON.stringify({
        refresh_token: refreshToken,
      }),
    });
  }
}

export function getInstallationId() {
  return session.installationId;
}

export function hasActiveSession() {
  return Boolean(session.accessToken || session.refreshToken);
}

export function clearAuthSession() {
  invalidateSession();
}
