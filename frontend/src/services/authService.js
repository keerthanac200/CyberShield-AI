
import { DEFAULT_API_BASE_URL } from './apiConstants.js';

const REFRESH_BUFFER_MS = 30_000;
const AUTH_TIMEOUT_MS = 15_000;
const LEGACY_CLIENT_ID_KEY = 'cybershield_client_id';
const REFRESH_TOKEN_STORAGE_KEY = 'cybershield_refresh_token';
const ROTATED_FINGERPRINTS_STORAGE_KEY = 'cybershield_rotated_refresh_fingerprints';
const REFRESH_LOCK_NAME = 'cybershield_auth_refresh';
const AUTH_SYNC_CHANNEL_NAME = 'cybershield_auth_sync';
const MAX_TRACKED_ROTATED_FINGERPRINTS = 20;

let session = {
  installationId: null,
  accessToken: null,
  refreshToken: null,
  accessExpiresAt: 0,
};

let sessionGeneration = 0;
let sessionPromise = null;
let refreshPromise = null;
let syncChannel = null;
let syncChannelMessageHandler = null;

// Tracks non-reversible fingerprints of refresh tokens already rotated by
// another same-origin tab (e.g., a duplicated tab sharing cloned sessionStorage).
const rotatedTokenFingerprints = new Set();

function readStoredRefreshToken() {
  try {
    const value = globalThis.sessionStorage?.getItem(REFRESH_TOKEN_STORAGE_KEY);
    return typeof value === 'string' && value.trim() ? value : null;
  } catch {
    return null;
  }
}

function writeStoredRefreshToken(token) {
  try {
    if (typeof token === 'string' && token.trim()) {
      globalThis.sessionStorage?.setItem(REFRESH_TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // Ignore storage access errors in private/restricted environments.
  }
}

function removeStoredRefreshToken() {
  try {
    globalThis.sessionStorage?.removeItem(REFRESH_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage access errors in private/restricted environments.
  }
}

function removeLegacyClientId() {
  try {
    globalThis.localStorage?.removeItem(LEGACY_CLIENT_ID_KEY);
  } catch {
    // Ignore storage access errors in private/restricted environments.
  }
}

/**
 * Compute a lightweight non-reversible fingerprint of a refresh token so
 * duplicate-tab notifications never broadcast or persist raw credentials.
 */
function fingerprintToken(token) {
  let h1 = 0xdeadbeef ^ token.length;
  let h2 = 0x41c6ce57 ^ token.length;
  for (let i = 0; i < token.length; i += 1) {
    const ch = token.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0)
    .toString(16)
    .padStart(8, '0')}`;
}

function recordRotatedFingerprint(fingerprint) {
  if (typeof fingerprint !== 'string' || !fingerprint) return;
  rotatedTokenFingerprints.delete(fingerprint);
  rotatedTokenFingerprints.add(fingerprint);
  while (rotatedTokenFingerprints.size > MAX_TRACKED_ROTATED_FINGERPRINTS) {
    const oldest = rotatedTokenFingerprints.values().next().value;
    rotatedTokenFingerprints.delete(oldest);
  }
}

function createRefreshCoordinationUnavailableError() {
  const error = new Error(
    'Unable to safely refresh session because shared browser storage is unavailable.'
  );
  error.code = 'refresh_storage_unavailable';
  return error;
}

function getSharedLocalStorage() {
  let storage;
  try {
    storage = globalThis.localStorage;
  } catch {
    throw createRefreshCoordinationUnavailableError();
  }
  if (
    !storage ||
    typeof storage.getItem !== 'function' ||
    typeof storage.setItem !== 'function'
  ) {
    throw createRefreshCoordinationUnavailableError();
  }
  return storage;
}

function readPersistedRotatedFingerprints() {
  const storage = getSharedLocalStorage();
  let raw;
  try {
    raw = storage.getItem(ROTATED_FINGERPRINTS_STORAGE_KEY);
  } catch {
    throw createRefreshCoordinationUnavailableError();
  }

  if (raw === null || raw === undefined || raw === '') {
    return [];
  }

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const deduped = [];
    const seen = new Set();
    for (const entry of parsed) {
      if (typeof entry === 'string' && entry.length > 0 && !seen.has(entry)) {
        seen.add(entry);
        deduped.push(entry);
      }
    }
    return deduped.slice(-MAX_TRACKED_ROTATED_FINGERPRINTS);
  } catch {
    // Treat corrupt JSON safely as empty; writability is verified below
    // before any refresh request is sent.
    return [];
  }
}

function writePersistedRotatedFingerprints(fingerprints) {
  const storage = getSharedLocalStorage();
  const bounded = fingerprints.slice(-MAX_TRACKED_ROTATED_FINGERPRINTS);
  try {
    storage.setItem(ROTATED_FINGERPRINTS_STORAGE_KEY, JSON.stringify(bounded));
  } catch {
    throw createRefreshCoordinationUnavailableError();
  }
}

function persistRotatedFingerprint(fingerprint) {
  if (typeof fingerprint !== 'string' || !fingerprint) return;
  const current = readPersistedRotatedFingerprints().filter((fp) => fp !== fingerprint);
  current.push(fingerprint);
  writePersistedRotatedFingerprints(current);
}

function initAuthSyncChannel() {
  if (typeof globalThis.BroadcastChannel !== 'function') {
    return null;
  }

  try {
    const channel = new globalThis.BroadcastChannel(AUTH_SYNC_CHANNEL_NAME);
    const handleMessage = (event) => {
      const payload = event?.data;
      if (
        payload &&
        payload.type === 'token_rotated' &&
        typeof payload.fingerprint === 'string'
      ) {
        recordRotatedFingerprint(payload.fingerprint);
      }
    };
    channel.addEventListener?.('message', handleMessage);
    // In Node.js, unref prevents a module-level BroadcastChannel from keeping
    // the event loop alive. No-op in browsers.
    if (typeof channel.unref === 'function') {
      channel.unref();
    }
    syncChannelMessageHandler = handleMessage;
    return channel;
  } catch {
    syncChannelMessageHandler = null;
    return null;
  }
}

/**
 * Deterministically close the module-level BroadcastChannel and detach its
 * message listener (used for test teardown and environment cleanup).
 */
export function closeAuthSyncChannel() {
  const channel = syncChannel;
  const handler = syncChannelMessageHandler;
  syncChannel = null;
  syncChannelMessageHandler = null;

  if (!channel) return;

  try {
    if (handler) {
      channel.removeEventListener?.('message', handler);
    }
    channel.close?.();
  } catch {
    // Ignore close errors in restricted environments.
  }
}

function notifyTokenRotated(consumedRefreshToken) {
  if (!syncChannel || typeof consumedRefreshToken !== 'string' || !consumedRefreshToken) {
    return;
  }

  try {
    syncChannel.postMessage({
      type: 'token_rotated',
      fingerprint: fingerprintToken(consumedRefreshToken),
    });
  } catch {
    // Ignore BroadcastChannel errors in restricted environments.
  }
}

function createRefreshLockUnavailableError() {
  const error = new Error(
    'Unable to safely refresh session because the Web Locks API is unavailable in this browser environment.'
  );
  error.code = 'refresh_lock_unavailable';
  return error;
}

async function runWithRefreshLock(fn) {
  if (typeof globalThis.navigator?.locks?.request !== 'function') {
    // Fail closed rather than running an unlocked refresh that could allow
    // duplicate tabs to replay the same rotating refresh token concurrently
    // and trigger backend token-family revocation.
    throw createRefreshLockUnavailableError();
  }

  return globalThis.navigator.locks.request(
    REFRESH_LOCK_NAME,
    { mode: 'exclusive' },
    fn
  );
}

removeLegacyClientId();
syncChannel = initAuthSyncChannel();

// Hydrate only the rotating refresh token on page reload.
// The access token always remains strictly in JavaScript memory.
const initialStoredRefreshToken = readStoredRefreshToken();
if (initialStoredRefreshToken) {
  session.refreshToken = initialStoredRefreshToken;
}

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
  removeStoredRefreshToken();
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

  writeStoredRefreshToken(data.refresh_token);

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
  const currentFingerprint = fingerprintToken(currentRefreshToken);

  const currentPromise = runWithRefreshLock(async () => {
    if (generation !== sessionGeneration) {
      throw createSessionInvalidatedError();
    }

    if (
      failedAccessToken &&
      session.accessToken &&
      session.accessToken !== failedAccessToken &&
      session.accessExpiresAt > Date.now()
    ) {
      return session.accessToken;
    }

    // Read shared synchronous localStorage inside the exclusive Web Lock so a
    // tab acquiring the lock before async BroadcastChannel delivery still sees
    // fingerprints rotated by another same-origin tab. Fail closed if shared
    // storage cannot be read or written.
    const persistedFingerprints = readPersistedRotatedFingerprints();
    if (
      rotatedTokenFingerprints.has(currentFingerprint) ||
      persistedFingerprints.includes(currentFingerprint)
    ) {
      recordRotatedFingerprint(currentFingerprint);
      if (session.refreshToken === currentRefreshToken) {
        clearSession();
      }
      const error = new Error(
        'Refresh token was already rotated by another tab.'
      );
      error.code = 'stale_refresh_token';
      throw error;
    }

    // Write-ahead reservation: persist the fingerprint in shared localStorage
    // BEFORE consuming the rotating refresh token on the backend. This verifies
    // actual capacity for the new entry and ensures stale tabs see the
    // fingerprint even if the response is lost, times out, fails to parse,
    // returns HTTP 5xx, or fails post-rotation storage persistence. Never roll
    // back this reservation after the refresh request has been dispatched.
    const reservedFingerprints = persistedFingerprints.filter(
      (fp) => fp !== currentFingerprint
    );
    reservedFingerprints.push(currentFingerprint);
    writePersistedRotatedFingerprints(reservedFingerprints);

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

      const accessToken = saveSession(data, generation);
      try {
        persistRotatedFingerprint(currentFingerprint);
      } catch (persistError) {
        // Post-rotation persistence failed after the backend already consumed
        // currentRefreshToken. Record locally and notify peers as
        // defense-in-depth, but fail closed instead of silently returning.
        // The pre-flight write-ahead reservation already placed the
        // fingerprint in shared localStorage unless external eviction occurred.
        recordRotatedFingerprint(currentFingerprint);
        notifyTokenRotated(currentRefreshToken);
        throw persistError;
      }
      notifyTokenRotated(currentRefreshToken);
      return accessToken;
    } catch (error) {
      if (
        generation === sessionGeneration &&
        (error.status === 401 || error.status === 403)
      ) {
        clearSession();
      }

      throw error;
    }
  });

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
  const generation = sessionGeneration;

  if (!session.accessToken) {
    if (session.refreshToken) {
      try {
        return await refreshSession();
      } catch (error) {
        if (
          generation === sessionGeneration &&
          (error?.status === 401 ||
            error?.status === 403 ||
            error?.code === 'stale_refresh_token')
        ) {
          return createSession();
        }
        throw error;
      }
    }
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

    if (
      generation === sessionGeneration &&
      (error?.status === 401 ||
        error?.status === 403 ||
        error?.code === 'stale_refresh_token')
    ) {
      return createSession();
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
