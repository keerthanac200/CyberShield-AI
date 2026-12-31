import { DEFAULT_API_BASE_URL, REQUEST_TIMEOUTS_MS } from './apiConstants.js';
import {
  clearAuthSession,
  getExistingAccessToken,
  getValidAccessToken,
  refreshSession,
} from './authService.js';

/**
 * Resolve and normalize the backend API base URL from Vite env.
 */
export function getApiBaseUrl() {
  const configured = import.meta.env?.VITE_API_BASE_URL;
  const base =
    typeof configured === 'string' && configured.trim()
      ? configured.trim()
      : DEFAULT_API_BASE_URL;
  return base.replace(/\/+$/, '');
}

/**
 * Structured error returned by the centralized API client.
 */
export class ApiError extends Error {
  constructor(message, { status = null, code = 'unknown', details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code; // 'timeout' | 'network' | 'validation' | 'http' | 'parse' | 'aborted'
    this.details = details;
  }
}

/**
 * Extract a human-readable safe error message from FastAPI error responses.
 * Supports `{ detail: "string" }` and `{ detail: [{ loc, msg, ... }] }` (422).
 */
function parseErrorDetail(body, status) {
  if (!body || typeof body !== 'object') {
    return status ? `Request failed with HTTP ${status}.` : 'Request failed.';
  }

  const { detail } = body;

  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim();
  }

  if (Array.isArray(detail) && detail.length > 0) {
    const messages = detail
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const msg = typeof item.msg === 'string' ? item.msg.trim() : '';
        const loc = Array.isArray(item.loc)
          ? item.loc.filter((part) => part !== 'body').join('.')
          : '';
        if (loc && msg) return `${loc}: ${msg}`;
        return msg || null;
      })
      .filter(Boolean);

    if (messages.length > 0) {
      return messages.join(' ');
    }
  }

  return status ? `Request failed with HTTP ${status}.` : 'Request failed.';
}

/**
 * Combine an optional external AbortSignal with a timeout AbortController.
 */
function createTimeoutController(timeoutMs, externalSignal) {
  const controller = new AbortController();
  let timedOut = false;

  const timerId = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      globalThis.clearTimeout(timerId);
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const cleanup = () => {
    globalThis.clearTimeout(timerId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  };

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup,
  };
}

function toApiError(error) {
  if (error instanceof ApiError) {
    return error;
  }

  const status = typeof error?.status === 'number' ? error.status : null;
  const code =
    typeof error?.code === 'string' && error.code
      ? error.code
      : status !== null
        ? 'http'
        : 'network';

  return new ApiError(
    error?.message || 'Unable to authenticate with the CyberShield AI backend.',
    { status, code }
  );
}

/**
 * Execute an HTTP request against the CyberShield AI backend.
 * Note: Never manually set `Content-Type` when sending `FormData`.
 */
export async function apiRequest(
  path,
  {
    method = 'GET',
    body = undefined,
    timeoutMs = REQUEST_TIMEOUTS_MS.health,
    signal = undefined,
    headers = {},
    requiresAuth = false,
    optionalAuth = false,
  } = {},
  _hasRetried = false
) {
  const baseUrl = getApiBaseUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${baseUrl}${normalizedPath}`;

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const requestHeaders = {
    Accept: 'application/json',
    ...headers,
  };

  let accessToken = null;
  if (requiresAuth) {
    if (signal?.aborted) {
      throw new ApiError('Request was cancelled.', { code: 'aborted' });
    }

    try {
      accessToken = await getValidAccessToken();
    } catch (error) {
      throw toApiError(error);
    }

    requestHeaders.Authorization = `Bearer ${accessToken}`;
  } else if (optionalAuth) {
    if (signal?.aborted) {
      throw new ApiError('Request was cancelled.', { code: 'aborted' });
    }

    accessToken = await getExistingAccessToken();

    if (accessToken) {
      requestHeaders.Authorization = `Bearer ${accessToken}`;
    } else {
      delete requestHeaders.Authorization;
    }
  } else {
    delete requestHeaders.Authorization;
  }

  let requestBody = undefined;
  if (body !== undefined) {
    if (isFormData) {
      requestBody = body;
      // Ensure the browser supplies the multipart boundary automatically.
      delete requestHeaders['Content-Type'];
    } else {
      requestHeaders['Content-Type'] = 'application/json';
      requestBody = JSON.stringify(body);
    }
  }

  const timeoutCtrl = createTimeoutController(timeoutMs, signal);

  try {
    const response = await fetch(url, {
      method,
      headers: requestHeaders,
      body: requestBody,
      signal: timeoutCtrl.signal,
    });

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    let parsedBody = null;

    try {
      parsedBody = isJson ? await response.json() : await response.text();
    } catch {
      parsedBody = null;
    }

    if (!response.ok) {
      if ((requiresAuth || (optionalAuth && accessToken)) && response.status === 401) {
        if (!_hasRetried) {
          timeoutCtrl.cleanup();

          try {
            await refreshSession({ failedAccessToken: accessToken });
          } catch (refreshError) {
            if (optionalAuth && !requiresAuth) {
              return apiRequest(
                path,
                { method, body, timeoutMs, signal, headers, requiresAuth: false, optionalAuth: false },
                true
              );
            }
            throw toApiError(refreshError);
          }

          return apiRequest(
            path,
            { method, body, timeoutMs, signal, headers, requiresAuth, optionalAuth },
            true
          );
        }

        clearAuthSession();
      }

      const errorMessage = parseErrorDetail(
        typeof parsedBody === 'object' ? parsedBody : null,
        response.status
      );
      throw new ApiError(errorMessage, {
        status: response.status,
        code: response.status === 422 ? 'validation' : 'http',
        details: typeof parsedBody === 'object' ? parsedBody?.detail ?? null : null,
      });
    }

    if (!isJson || parsedBody === null || typeof parsedBody !== 'object') {
      throw new ApiError('The backend returned an unexpected non-JSON response.', {
        status: response.status,
        code: 'parse',
      });
    }

    return parsedBody;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    if (error?.name === 'AbortError') {
      if (timeoutCtrl.didTimeout()) {
        throw new ApiError(
          'The request timed out. If the backend was sleeping or initializing OCR, please wait a moment and try again.',
          { code: 'timeout' }
        );
      }
      throw new ApiError('Request was cancelled.', { code: 'aborted' });
    }

    throw new ApiError(
      'Unable to reach the CyberShield AI backend. Please check your internet connection or try again later.',
      { code: 'network' }
    );
  } finally {
    timeoutCtrl.cleanup();
  }
}
