import assert from 'node:assert/strict';
import { after, beforeEach, describe, it } from 'node:test';
import { Worker } from 'node:worker_threads';

// Mock minimal localStorage and sessionStorage before importing authService.
const storageMap = new Map([
  ['cybershield_client_id', 'legacy-client-id'],
  ['unrelated_setting', 'keep-me'],
]);

const sessionStorageMap = new Map();

globalThis.localStorage = {
  getItem: (key) => storageMap.get(key) ?? null,
  setItem: (key, value) => storageMap.set(key, String(value)),
  removeItem: (key) => storageMap.delete(key),
  clear: () => storageMap.clear(),
};

globalThis.sessionStorage = {
  getItem: (key) => sessionStorageMap.get(key) ?? null,
  setItem: (key, value) => sessionStorageMap.set(key, String(value)),
  removeItem: (key) => sessionStorageMap.delete(key),
  clear: () => sessionStorageMap.clear(),
};

// Mock Web Locks API by default (matching modern browser environments) so
// existing refresh, rotation, reload, and error-handling tests exercise the
// locked refresh path. Dedicated tests below explicitly remove navigator.locks.
let defaultLockChain = Promise.resolve();
const defaultNavigatorLocks = {
  request: async (_name, _opts, fn) => {
    const prev = defaultLockChain;
    let release;
    defaultLockChain = new Promise((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  },
};

Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { locks: defaultNavigatorLocks },
});

const REFRESH_STORAGE_KEY = 'cybershield_refresh_token';
const ROTATED_FINGERPRINTS_STORAGE_KEY = 'cybershield_rotated_refresh_fingerprints';

const {
  clearAuthSession,
  closeAuthSyncChannel,
  createSession,
  getExistingAccessToken,
  getInstallationId,
  getValidAccessToken,
  hasActiveSession,
  logout,
  onSessionReplaced,
  refreshSession,
} = await import('./authService.js');

after(() => {
  closeAuthSyncChannel();
});
const { apiRequest } = await import('./apiClient.js');
const {
  analyzeMessage,
  analyzeScreenshot,
  analyzeUrl,
  deleteAllReports,
  deleteReport,
  getReportDetail,
  getReports,
  getReportSummary,
} = await import('./cybershieldApi.js');

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function makeSessionPayload(suffix, expiresIn = 300) {
  return {
    installation_id: `inst-${suffix}`,
    access_token: `access-${suffix}`,
    refresh_token: `refresh-${suffix}`,
    token_type: 'Bearer',
    expires_in: expiresIn,
  };
}

let fetchCalls = [];
let mockFetchImpl = null;

globalThis.fetch = async (url, options = {}) => {
  fetchCalls.push({ url, options });
  return mockFetchImpl(url, options);
};

beforeEach(() => {
  clearAuthSession();
  storageMap.delete(ROTATED_FINGERPRINTS_STORAGE_KEY);
  fetchCalls = [];
  mockFetchImpl = async () => jsonResponse({});
});

describe('legacy migration', () => {
  it('removes only cybershield_client_id and preserves unrelated localStorage keys', () => {
    assert.equal(storageMap.has('cybershield_client_id'), false);
    assert.equal(storageMap.get('unrelated_setting'), 'keep-me');
  });
});

describe('authService session lifecycle', () => {
  it('deduplicates concurrent createSession calls and sends empty body without auth header', async () => {
    let calls = 0;
    mockFetchImpl = async (url) => {
      assert.ok(url.endsWith('/api/v1/auth/session'));
      calls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return jsonResponse(makeSessionPayload('1'), 201);
    };

    const [t1, t2] = await Promise.all([createSession(), createSession()]);
    assert.equal(t1, 'access-1');
    assert.equal(t2, 'access-1');
    assert.equal(calls, 1);
    assert.equal(getInstallationId(), 'inst-1');
    assert.equal(hasActiveSession(), true);

    const reqOpts = fetchCalls[0].options;
    assert.equal(reqOpts.method, 'POST');
    assert.equal(reqOpts.body, undefined);
    assert.equal(reqOpts.headers.Authorization, undefined);
    assert.notEqual(reqOpts.credentials, 'include');
    // Tokens must never be persisted to localStorage.
    assert.equal(storageMap.size, 1);
  });

  it('serializes concurrent refreshSession calls (single-flight)', async () => {
    mockFetchImpl = async (url, options) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('1'), 201);
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        assert.deepEqual(JSON.parse(options.body), { refresh_token: 'refresh-1' });
        await new Promise((r) => setTimeout(r, 15));
        return jsonResponse(makeSessionPayload('2'));
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    const [r1, r2] = await Promise.all([refreshSession(), refreshSession()]);
    assert.equal(r1, 'access-2');
    assert.equal(r2, 'access-2');

    const refreshCalls = fetchCalls.filter((c) => c.url.endsWith('/api/v1/auth/refresh'));
    assert.equal(refreshCalls.length, 1);
  });

  it('refreshes proactively when access token expires within 30 seconds', async () => {
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('expiring', 10));
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        return jsonResponse(makeSessionPayload('fresh', 300));
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    const token = await getValidAccessToken();
    assert.equal(token, 'access-fresh');
  });

  it('preserves valid credentials on refresh 503, network error, and timeout', async () => {
    const cases = [
      {
        suffix: '503',
        respond: () => jsonResponse({ detail: 'Service unavailable' }, 503),
        assertError: (err) => err.status === 503,
      },
      {
        suffix: 'net',
        respond: () => {
          throw new TypeError('Failed to fetch');
        },
        assertError: (err) => err.code === 'network',
      },
      {
        suffix: 'timeout',
        respond: () => {
          const abortErr = new Error('aborted');
          abortErr.name = 'AbortError';
          throw abortErr;
        },
        assertError: (err) => err.code === 'timeout',
      },
    ];

    for (const testCase of cases) {
      clearAuthSession();
      storageMap.delete(ROTATED_FINGERPRINTS_STORAGE_KEY);

      mockFetchImpl = async (url) => {
        if (url.endsWith('/api/v1/auth/session')) {
          return jsonResponse(makeSessionPayload(testCase.suffix, 300));
        }
        return testCase.respond();
      };

      await createSession();
      await assert.rejects(() => refreshSession(), testCase.assertError);
      assert.equal(hasActiveSession(), true);
      assert.equal(await getValidAccessToken(), `access-${testCase.suffix}`);
    }
  });

  it('clears credentials on invalid/reused refresh token (401/403)', async () => {
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('1', 300));
      }
      return jsonResponse({ detail: 'Invalid refresh token' }, 401);
    };

    await createSession();
    await assert.rejects(() => refreshSession(), (err) => err.status === 401);
    assert.equal(hasActiveSession(), false);
    assert.equal(getInstallationId(), null);
  });

  it('sends refresh token and bearer access token on logout and handles 200 { success: true }', async () => {
    mockFetchImpl = async (url, options) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('1', 300), 201);
      }
      if (url.endsWith('/api/v1/auth/logout')) {
        assert.equal(options.headers.Authorization, 'Bearer access-1');
        assert.deepEqual(JSON.parse(options.body), { refresh_token: 'refresh-1' });
        return jsonResponse({ success: true }, 200);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    await logout();
    assert.equal(hasActiveSession(), false);
    assert.equal(getInstallationId(), null);
  });

  it('still clears session on logout when server returns 204 No Content', async () => {
    mockFetchImpl = async (url, options) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('1', 300), 201);
      }
      if (url.endsWith('/api/v1/auth/logout')) {
        assert.equal(options.headers.Authorization, 'Bearer access-1');
        assert.deepEqual(JSON.parse(options.body), { refresh_token: 'refresh-1' });
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    await logout();
    assert.equal(hasActiveSession(), false);
    assert.equal(getInstallationId(), null);
  });
});

describe('apiClient and cybershieldApi integration', () => {
  it('keeps message, screenshot, and URL analysis anonymous without Authorization or X-Client-Id headers', async () => {
    mockFetchImpl = async () => jsonResponse({ risk_level: 'low' });
    const fakeFile = new File(['png-bytes'], 'anon.png', { type: 'image/png' });

    await analyzeMessage('hello world');
    await analyzeScreenshot(fakeFile);
    await analyzeUrl('https://example.com');

    assert.equal(fetchCalls.length, 3);
    for (const call of fetchCalls) {
      assert.equal(call.options.headers.Authorization, undefined);
      assert.equal(call.options.headers['X-Client-Id'], undefined);
      assert.notEqual(call.options.credentials, 'include');
    }
    const screenshotCall = fetchCalls.find((c) => c.url.endsWith('/analyze/screenshot'));
    assert.ok(screenshotCall.options.body instanceof FormData);
    assert.equal(screenshotCall.options.headers['Content-Type'], undefined);
    assert.equal(hasActiveSession(), false);
  });

  it('strips stale Authorization header from anonymous requests', async () => {
    mockFetchImpl = async () => jsonResponse({ ok: true });

    await apiRequest('/api/v1/analyze/message', {
      method: 'POST',
      body: { message: 'hi' },
      headers: { Authorization: 'Bearer stale-token' },
      optionalAuth: true,
    });

    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].options.headers.Authorization, undefined);
  });

  it('attaches Bearer token to all report endpoints lazily', async () => {
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('r1', 300));
      }
      return jsonResponse({ ok: true });
    };

    await getReports();
    await getReportSummary();
    await getReportDetail('abc');
    await deleteReport('abc');
    await deleteAllReports();

    const reportCalls = fetchCalls.filter((c) => c.url.includes('/api/v1/reports'));
    assert.equal(reportCalls.length, 5);
    for (const call of reportCalls) {
      assert.equal(call.options.headers.Authorization, 'Bearer access-r1');
      assert.equal(call.options.headers['X-Client-Id'], undefined);
      assert.notEqual(call.options.credentials, 'include');
    }
  });

  it('retries a protected request exactly once after 401 and refreshes once', async () => {
    let reportAttempt = 0;
    mockFetchImpl = async (url, options) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('1', 300));
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        return jsonResponse(makeSessionPayload('2', 300));
      }
      if (url.includes('/api/v1/reports')) {
        reportAttempt += 1;
        if (reportAttempt === 1) {
          assert.equal(options.headers.Authorization, 'Bearer access-1');
          return jsonResponse({ detail: 'Token expired' }, 401);
        }
        assert.equal(options.headers.Authorization, 'Bearer access-2');
        return jsonResponse({ items: [] });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const result = await apiRequest('/api/v1/reports', { requiresAuth: true });
    assert.deepEqual(result, { items: [] });
    assert.equal(reportAttempt, 2);
    const refreshCalls = fetchCalls.filter((c) => c.url.endsWith('/api/v1/auth/refresh'));
    assert.equal(refreshCalls.length, 1);
  });

  it('clears credentials and stops retrying if the retried request still returns 401', async () => {
    let reportAttempt = 0;
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('1', 300));
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        return jsonResponse(makeSessionPayload('2', 300));
      }
      if (url.includes('/api/v1/reports')) {
        reportAttempt += 1;
        return jsonResponse({ detail: 'Unauthorized' }, 401);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await assert.rejects(
      () => apiRequest('/api/v1/reports', { requiresAuth: true }),
      (err) => err.status === 401
    );
    assert.equal(reportAttempt, 2);
    assert.equal(hasActiveSession(), false);
  });
});

describe('optional auth for analysis endpoints', () => {
  it('attaches Bearer token to message, screenshot, and URL analysis when a session exists', async () => {
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('opt', 300));
      }
      return jsonResponse({ risk_level: 'low' });
    };

    await createSession();
    const fakeFile = new File(['png-bytes'], 'test.png', { type: 'image/png' });

    await analyzeMessage('check this message');
    await analyzeScreenshot(fakeFile);
    await analyzeUrl('https://example.com');

    const analysisCalls = fetchCalls.filter((c) => c.url.includes('/api/v1/analyze/'));
    assert.equal(analysisCalls.length, 3);
    for (const call of analysisCalls) {
      assert.equal(call.options.headers.Authorization, 'Bearer access-opt');
      assert.equal(call.options.headers['X-Client-Id'], undefined);
      assert.notEqual(call.options.credentials, 'include');
    }

    // FormData upload must not manually set Content-Type.
    const screenshotCall = analysisCalls.find((c) => c.url.endsWith('/analyze/screenshot'));
    assert.ok(screenshotCall.options.body instanceof FormData);
    assert.equal(screenshotCall.options.headers['Content-Type'], undefined);
  });

  it('refreshes expiring token for analysis without creating a new session', async () => {
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('exp', 5));
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        return jsonResponse(makeSessionPayload('ref', 300));
      }
      return jsonResponse({ risk_level: 'low' });
    };

    await createSession();
    await analyzeMessage('check expiring');

    const sessionCalls = fetchCalls.filter((c) => c.url.endsWith('/api/v1/auth/session'));
    assert.equal(sessionCalls.length, 1);
    const analysisCall = fetchCalls.find((c) => c.url.endsWith('/analyze/message'));
    assert.equal(analysisCall.options.headers.Authorization, 'Bearer access-ref');
  });

  it('retries analysis once with refreshed token on 401', async () => {
    let attempts = 0;
    mockFetchImpl = async (url, options) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('1', 300));
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        return jsonResponse(makeSessionPayload('2', 300));
      }
      if (url.endsWith('/api/v1/analyze/message')) {
        attempts += 1;
        if (attempts === 1) {
          assert.equal(options.headers.Authorization, 'Bearer access-1');
          return jsonResponse({ detail: 'Expired' }, 401);
        }
        assert.equal(options.headers.Authorization, 'Bearer access-2');
        return jsonResponse({ risk_level: 'low' });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    const result = await analyzeMessage('retry me');
    assert.deepEqual(result, { risk_level: 'low' });
    assert.equal(attempts, 2);
  });

  it('falls back to anonymous analysis once if refresh fails on 401', async () => {
    let attempts = 0;
    mockFetchImpl = async (url, options) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('1', 300));
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        return jsonResponse({ detail: 'Invalid refresh' }, 401);
      }
      if (url.endsWith('/api/v1/analyze/message')) {
        attempts += 1;
        if (attempts === 1) {
          assert.equal(options.headers.Authorization, 'Bearer access-1');
          return jsonResponse({ detail: 'Expired' }, 401);
        }
        assert.equal(options.headers.Authorization, undefined);
        return jsonResponse({ risk_level: 'low' });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    const result = await analyzeMessage('fallback anon');
    assert.deepEqual(result, { risk_level: 'low' });
    assert.equal(attempts, 2);
    assert.equal(hasActiveSession(), false);
  });

  it('retries analysis at most once when retried request still returns 401', async () => {
    let attempts = 0;
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('1', 300), 201);
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        return jsonResponse(makeSessionPayload('2', 300));
      }
      if (url.endsWith('/api/v1/analyze/message')) {
        attempts += 1;
        return jsonResponse({ detail: 'Unauthorized' }, 401);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    await assert.rejects(() => analyzeMessage('still 401'), (err) => err.status === 401);
    assert.equal(attempts, 2);
    assert.equal(hasActiveSession(), false);
  });
});

describe('logout race condition protection', () => {
  it('prevents an in-flight createSession from restoring credentials after logout', async () => {
    let resolveSession;
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return new Promise((resolve) => {
          resolveSession = resolve;
        });
      }
      return jsonResponse({ success: true }, 200);
    };

    const pendingCreate = createSession();
    await logout();
    resolveSession(jsonResponse(makeSessionPayload('stale', 300), 201));

    await assert.rejects(() => pendingCreate, (err) => err.code === 'aborted');
    assert.equal(hasActiveSession(), false);
    assert.equal(getInstallationId(), null);
  });

  it('prevents a stale createSession response from overwriting a newer session', async () => {
    let resolveOldSession;
    let calls = 0;
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        calls += 1;
        if (calls === 1) {
          return new Promise((resolve) => {
            resolveOldSession = resolve;
          });
        }
        return jsonResponse(makeSessionPayload('newer', 300), 201);
      }
      return jsonResponse({ success: true }, 200);
    };

    const oldCreate = createSession();
    await logout();
    const newerToken = await createSession();
    assert.equal(newerToken, 'access-newer');

    resolveOldSession(jsonResponse(makeSessionPayload('older', 300), 201));
    await assert.rejects(() => oldCreate, (err) => err.code === 'aborted');

    assert.equal(hasActiveSession(), true);
    assert.equal(getInstallationId(), 'inst-newer');
    assert.equal(await getValidAccessToken(), 'access-newer');
  });

  it('prevents an in-flight refreshSession from restoring credentials after logout', async () => {
    let resolveRefresh;
    let notifyRefreshStarted;
    const refreshStarted = new Promise((resolve) => {
      notifyRefreshStarted = resolve;
    });
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('1', 300), 201);
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        return new Promise((resolve) => {
          resolveRefresh = resolve;
          notifyRefreshStarted();
        });
      }
      if (url.endsWith('/api/v1/auth/logout')) {
        return jsonResponse({ success: true }, 200);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    const pendingRefresh = refreshSession();
    await refreshStarted;
    await logout();
    resolveRefresh(jsonResponse(makeSessionPayload('stale-refresh', 300)));

    await assert.rejects(() => pendingRefresh, (err) => err.code === 'aborted');
    assert.equal(hasActiveSession(), false);
    assert.equal(getInstallationId(), null);
  });

  it('does not let a stale refresh 401 clear a new session created after logout', async () => {
    let resolveRefresh;
    let notifyRefreshStarted;
    const refreshStarted = new Promise((resolve) => {
      notifyRefreshStarted = resolve;
    });
    let sessionCount = 0;
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        sessionCount += 1;
        return jsonResponse(makeSessionPayload(`new-${sessionCount}`, 300), 201);
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        return new Promise((resolve) => {
          resolveRefresh = resolve;
          notifyRefreshStarted();
        });
      }
      if (url.endsWith('/api/v1/auth/logout')) {
        return jsonResponse({ success: true }, 200);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    const staleRefresh = refreshSession();
    await refreshStarted;
    await logout();
    const newToken = await createSession();
    assert.equal(newToken, 'access-new-2');

    resolveRefresh(jsonResponse({ detail: 'Invalid refresh token' }, 401));
    await assert.rejects(() => staleRefresh, (err) => err.status === 401);

    assert.equal(hasActiveSession(), true);
    assert.equal(getInstallationId(), 'inst-new-2');
    assert.equal(sessionStorageMap.get(REFRESH_STORAGE_KEY), 'refresh-new-2');
  });

  it('does not persist refresh token to sessionStorage when createSession resolves after logout', async () => {
    let resolveSession;
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return new Promise((resolve) => {
          resolveSession = resolve;
        });
      }
      return jsonResponse({ success: true }, 200);
    };

    const pendingCreate = createSession();
    await logout();
    resolveSession(jsonResponse(makeSessionPayload('late', 300), 201));

    await assert.rejects(() => pendingCreate, (err) => err.code === 'aborted');
    assert.equal(sessionStorageMap.has(REFRESH_STORAGE_KEY), false);
  });

  it('does not restore refresh token to sessionStorage when refreshSession resolves after logout', async () => {
    let resolveRefresh;
    let notifyRefreshStarted;
    const refreshStarted = new Promise((resolve) => {
      notifyRefreshStarted = resolve;
    });
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('1', 300), 201);
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        return new Promise((resolve) => {
          resolveRefresh = resolve;
          notifyRefreshStarted();
        });
      }
      if (url.endsWith('/api/v1/auth/logout')) {
        return jsonResponse({ success: true }, 200);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    const pendingRefresh = refreshSession();
    await refreshStarted;
    await logout();
    assert.equal(sessionStorageMap.has(REFRESH_STORAGE_KEY), false);

    resolveRefresh(jsonResponse(makeSessionPayload('late-ref', 300)));
    await assert.rejects(() => pendingRefresh, (err) => err.code === 'aborted');
    assert.equal(sessionStorageMap.has(REFRESH_STORAGE_KEY), false);
  });
});

describe('persistent session recovery with sessionStorage', () => {
  it('stores only the rotating refresh token in sessionStorage and keeps access token in memory only', async () => {
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('s1', 300), 201);
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        return jsonResponse(makeSessionPayload('s2', 300), 200);
      }
      if (url.endsWith('/api/v1/auth/logout')) {
        return jsonResponse({ success: true }, 200);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    assert.equal(sessionStorageMap.size, 1);
    assert.equal(sessionStorageMap.get(REFRESH_STORAGE_KEY), 'refresh-s1');
    assert.equal(storageMap.size, 1); // only unrelated_setting

    await refreshSession();
    assert.equal(sessionStorageMap.size, 1);
    assert.equal(sessionStorageMap.get(REFRESH_STORAGE_KEY), 'refresh-s2');
    // localStorage may contain only unrelated settings and non-reversible
    // rotated token fingerprints—never raw access or refresh tokens.
    assert.equal(storageMap.size, 2);
    assert.equal(storageMap.get('unrelated_setting'), 'keep-me');
    const persistedRaw = storageMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY);
    assert.equal(typeof persistedRaw, 'string');
    const persistedList = JSON.parse(persistedRaw);
    assert.equal(Array.isArray(persistedList), true);
    assert.equal(persistedList.length, 1);
    assert.equal(persistedRaw.includes('refresh-s1'), false);
    assert.equal(persistedRaw.includes('refresh-s2'), false);
    assert.equal(persistedRaw.includes('access-s1'), false);
    assert.equal(persistedRaw.includes('access-s2'), false);

    await logout();
    assert.equal(sessionStorageMap.size, 0);
  });

  it('restores session on page reload via POST /api/v1/auth/refresh before creating a new session', async () => {
    sessionStorageMap.set(REFRESH_STORAGE_KEY, 'refresh-persisted');
    const reloadedAuth = await import('./authService.js?reload=1');

    try {
      assert.equal(reloadedAuth.hasActiveSession(), true);
      assert.equal(reloadedAuth.getInstallationId(), null);

      mockFetchImpl = async (url, options) => {
        if (url.endsWith('/api/v1/auth/refresh')) {
          assert.deepEqual(JSON.parse(options.body), { refresh_token: 'refresh-persisted' });
          return jsonResponse(makeSessionPayload('restored', 300), 200);
        }
        throw new Error(`Unexpected URL: ${url}`);
      };

      const token = await reloadedAuth.getValidAccessToken();
      assert.equal(token, 'access-restored');
      assert.equal(reloadedAuth.getInstallationId(), 'inst-restored');
      assert.equal(sessionStorageMap.get(REFRESH_STORAGE_KEY), 'refresh-restored');

      const sessionCalls = fetchCalls.filter((c) => c.url.endsWith('/api/v1/auth/session'));
      assert.equal(sessionCalls.length, 0);
    } finally {
      reloadedAuth.clearAuthSession();
      reloadedAuth.closeAuthSyncChannel();
    }
  });

  it('restores session on reload for optional auth without creating a new session', async () => {
    sessionStorageMap.set(REFRESH_STORAGE_KEY, 'refresh-opt-reload');
    const reloadedAuth = await import('./authService.js?reload=2');

    try {
      mockFetchImpl = async (url, options) => {
        if (url.endsWith('/api/v1/auth/refresh')) {
          assert.deepEqual(JSON.parse(options.body), { refresh_token: 'refresh-opt-reload' });
          return jsonResponse(makeSessionPayload('opt-restored', 300), 200);
        }
        throw new Error(`Unexpected URL: ${url}`);
      };

      const token = await reloadedAuth.getExistingAccessToken();
      assert.equal(token, 'access-opt-restored');
      assert.equal(sessionStorageMap.get(REFRESH_STORAGE_KEY), 'refresh-opt-restored');
      assert.equal(fetchCalls.filter((c) => c.url.endsWith('/api/v1/auth/session')).length, 0);
    } finally {
      reloadedAuth.clearAuthSession();
      reloadedAuth.closeAuthSyncChannel();
    }
  });

  it('clears stored refresh token on HTTP 403 refresh failure and allows new session creation', async () => {
    sessionStorageMap.set(REFRESH_STORAGE_KEY, 'refresh-revoked-403');
    const reloadedAuth = await import('./authService.js?reload=3');

    try {
      mockFetchImpl = async (url) => {
        if (url.endsWith('/api/v1/auth/refresh')) {
          return jsonResponse({ detail: 'Forbidden' }, 403);
        }
        if (url.endsWith('/api/v1/auth/session')) {
          return jsonResponse(makeSessionPayload('after-403', 300), 201);
        }
        throw new Error(`Unexpected URL: ${url}`);
      };

      const token = await reloadedAuth.getValidAccessToken();
      assert.equal(token, 'access-after-403');
      assert.equal(sessionStorageMap.get(REFRESH_STORAGE_KEY), 'refresh-after-403');
      assert.equal(fetchCalls.filter((c) => c.url.endsWith('/api/v1/auth/refresh')).length, 1);
      assert.equal(fetchCalls.filter((c) => c.url.endsWith('/api/v1/auth/session')).length, 1);
    } finally {
      reloadedAuth.clearAuthSession();
      reloadedAuth.closeAuthSyncChannel();
    }
  });

  it('preserves stored refresh token on temporary 429, 503, timeout, and network errors without creating a new session', async () => {
    const cases = [
      {
        name: '429',
        reloadId: 4,
        impl: async () => jsonResponse({ detail: 'Too many requests' }, 429),
        check: (err) => err.status === 429,
      },
      {
        name: '503',
        reloadId: 5,
        impl: async () => jsonResponse({ detail: 'Service unavailable' }, 503),
        check: (err) => err.status === 503,
      },
      {
        name: 'timeout',
        reloadId: 6,
        impl: async () => {
          const abortErr = new Error('aborted');
          abortErr.name = 'AbortError';
          throw abortErr;
        },
        check: (err) => err.code === 'timeout',
      },
      {
        name: 'network',
        reloadId: 7,
        impl: async () => {
          throw new TypeError('Failed to fetch');
        },
        check: (err) => err.code === 'network',
      },
    ];

    for (const tc of cases) {
      fetchCalls = [];
      const tokenValue = `refresh-temp-${tc.name}`;
      sessionStorageMap.set(REFRESH_STORAGE_KEY, tokenValue);
      const reloadedAuth = await import(`./authService.js?reload=${tc.reloadId}`);
      try {
        mockFetchImpl = tc.impl;

        await assert.rejects(() => reloadedAuth.getValidAccessToken(), tc.check);
        assert.equal(
          sessionStorageMap.get(REFRESH_STORAGE_KEY),
          tokenValue,
          `${tc.name} must preserve stored refresh token`
        );
        assert.equal(
          fetchCalls.filter((c) => c.url.endsWith('/api/v1/auth/session')).length,
          0,
          `${tc.name} must not silently create a new session`
        );
      } finally {
        reloadedAuth.clearAuthSession();
        reloadedAuth.closeAuthSyncChannel();
      }
    }
  });
});

describe('duplicate-tab refresh coordination', () => {
  it('prevents concurrent refresh from duplicated tabs from replaying a rotated token or broadcasting raw credentials', async () => {
    const originalBroadcastChannel = globalThis.BroadcastChannel;
    const originalNavigator = globalThis.navigator;
    const originalSessionStorage = globalThis.sessionStorage;

    const channels = [];
    const broadcastedPayloads = [];
    let lockChain = Promise.resolve();

    class MockBroadcastChannel {
      constructor(name) {
        this.name = name;
        this.listeners = [];
        channels.push(this);
      }
      addEventListener(type, fn) {
        if (type === 'message') this.listeners.push(fn);
      }
      removeEventListener(type, fn) {
        this.listeners = this.listeners.filter((l) => l !== fn);
      }
      postMessage(data) {
        broadcastedPayloads.push(data);
        for (const ch of channels) {
          if (ch !== this && ch.name === this.name) {
            for (const fn of ch.listeners) {
              fn({ data });
            }
          }
        }
      }
      close() {}
    }

    globalThis.BroadcastChannel = MockBroadcastChannel;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        locks: {
          request: async (_name, _opts, fn) => {
            const prev = lockChain;
            let release;
            lockChain = new Promise((resolve) => {
              release = resolve;
            });
            await prev;
            try {
              return await fn();
            } finally {
              release();
            }
          },
        },
      },
    });

    const tabAStorage = new Map([[REFRESH_STORAGE_KEY, 'refresh-dup-1']]);
    const tabBStorage = new Map([[REFRESH_STORAGE_KEY, 'refresh-dup-1']]);
    const makeStorage = (map) => ({
      getItem: (key) => map.get(key) ?? null,
      setItem: (key, value) => map.set(key, String(value)),
      removeItem: (key) => map.delete(key),
      clear: () => map.clear(),
    });

    let tabA;
    let tabB;
    try {
      globalThis.sessionStorage = makeStorage(tabAStorage);
      tabA = await import('./authService.js?tab=A');

      globalThis.sessionStorage = makeStorage(tabBStorage);
      tabB = await import('./authService.js?tab=B');

      let refreshCalls = 0;
      mockFetchImpl = async (url, options) => {
        if (url.endsWith('/api/v1/auth/refresh')) {
          refreshCalls += 1;
          const body = JSON.parse(options.body);
          assert.equal(body.refresh_token, 'refresh-dup-1');
          await new Promise((r) => setTimeout(r, 15));
          return jsonResponse(makeSessionPayload('dup-2', 300), 200);
        }
        throw new Error(`Unexpected URL: ${url}`);
      };

      const [resA, resB] = await Promise.allSettled([
        tabA.refreshSession(),
        tabB.refreshSession(),
      ]);

      assert.equal(resA.status, 'fulfilled');
      assert.equal(resA.value, 'access-dup-2');
      assert.equal(resB.status, 'rejected');
      assert.equal(resB.reason.code, 'stale_refresh_token');
      // Only ONE refresh request hit the backend; Tab B did not replay refresh-dup-1.
      assert.equal(refreshCalls, 1);

      // No raw refresh token or access token may be broadcast.
      assert.equal(broadcastedPayloads.length, 1);
      const serialized = JSON.stringify(broadcastedPayloads[0]);
      assert.equal(serialized.includes('refresh-dup-1'), false);
      assert.equal(serialized.includes('refresh-dup-2'), false);
      assert.equal(serialized.includes('access-dup-2'), false);
      assert.equal(broadcastedPayloads[0].type, 'token_rotated');
      assert.equal(typeof broadcastedPayloads[0].fingerprint, 'string');
    } finally {
      tabA?.clearAuthSession();
      tabA?.closeAuthSyncChannel();
      tabB?.clearAuthSession();
      tabB?.closeAuthSyncChannel();
      globalThis.BroadcastChannel = originalBroadcastChannel;
      globalThis.sessionStorage = originalSessionStorage;
      if (originalNavigator === undefined) {
        delete globalThis.navigator;
      } else {
        Object.defineProperty(globalThis, 'navigator', {
          configurable: true,
          value: originalNavigator,
        });
      }
    }
  });

  it('prevents replay when Tab B acquires the Web Lock before async BroadcastChannel delivery', async () => {
    const originalBroadcastChannel = globalThis.BroadcastChannel;
    const originalNavigator = globalThis.navigator;
    const originalSessionStorage = globalThis.sessionStorage;
    const originalLocalStorage = globalThis.localStorage;

    const channels = [];
    const broadcastedPayloads = [];
    const deferredMessages = [];

    class DeferredBroadcastChannel {
      constructor(name) {
        this.name = name;
        this.listeners = [];
        channels.push(this);
      }
      addEventListener(type, fn) {
        if (type === 'message') this.listeners.push(fn);
      }
      removeEventListener(type, fn) {
        this.listeners = this.listeners.filter((l) => l !== fn);
      }
      postMessage(data) {
        broadcastedPayloads.push(data);
        // Queue message for manual deferred delivery instead of dispatching synchronously.
        for (const ch of channels) {
          if (ch !== this && ch.name === this.name) {
            for (const fn of ch.listeners) {
              deferredMessages.push(() => fn({ data }));
            }
          }
        }
      }
      close() {}
    }

    const deferred = () => {
      let resolve;
      let reject;
      const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };

    // Deterministic manual Web Lock controller (no setTimeout / timing luck).
    const lockWaiters = [];
    let lockHeld = false;
    const acquireLock = () => {
      if (!lockHeld) {
        lockHeld = true;
        return Promise.resolve();
      }
      const gate = deferred();
      lockWaiters.push(gate);
      return gate.promise;
    };
    const releaseLock = () => {
      const next = lockWaiters.shift();
      if (next) {
        next.resolve();
      } else {
        lockHeld = false;
      }
    };

    const tabBWaitingForLock = deferred();
    let lockRequests = 0;

    globalThis.BroadcastChannel = DeferredBroadcastChannel;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        locks: {
          request: async (_name, _opts, fn) => {
            lockRequests += 1;
            const requestIndex = lockRequests;
            if (requestIndex === 2) {
              tabBWaitingForLock.resolve();
            }
            await acquireLock();
            globalThis.sessionStorage = makeStorage(
              requestIndex === 1 ? tabAStorage : tabBStorage
            );
            try {
              return await fn();
            } finally {
              releaseLock();
            }
          },
        },
      },
    });

    const sharedLocalMap = new Map();
    globalThis.localStorage = {
      getItem: (key) => sharedLocalMap.get(key) ?? null,
      setItem: (key, value) => sharedLocalMap.set(key, String(value)),
      removeItem: (key) => sharedLocalMap.delete(key),
      clear: () => sharedLocalMap.clear(),
    };

    const tabAStorage = new Map([[REFRESH_STORAGE_KEY, 'refresh-async-1']]);
    const tabBStorage = new Map([[REFRESH_STORAGE_KEY, 'refresh-async-1']]);
    const makeStorage = (map) => ({
      getItem: (key) => map.get(key) ?? null,
      setItem: (key, value) => map.set(key, String(value)),
      removeItem: (key) => map.delete(key),
      clear: () => map.clear(),
    });

    let tabA;
    let tabB;
    try {
      globalThis.sessionStorage = makeStorage(tabAStorage);
      tabA = await import('./authService.js?asynctab=A');

      globalThis.sessionStorage = makeStorage(tabBStorage);
      tabB = await import('./authService.js?asynctab=B');

      const consumedTokens = new Set();
      let familyRevoked = false;
      let refreshCalls = 0;
      const tabARefreshGate = deferred();
      const tabARefreshStarted = deferred();

      mockFetchImpl = async (url, options) => {
        if (url.endsWith('/api/v1/auth/refresh')) {
          refreshCalls += 1;
          const body = JSON.parse(options.body);
          if (consumedTokens.has(body.refresh_token)) {
            familyRevoked = true;
            return jsonResponse({ detail: 'Refresh token reuse detected' }, 401);
          }
          tabARefreshStarted.resolve();
          await tabARefreshGate.promise;
          consumedTokens.add(body.refresh_token);
          return jsonResponse(makeSessionPayload('async-2', 300), 200);
        }
        throw new Error(`Unexpected URL: ${url}`);
      };

      // Start Tab A and wait until it holds the Web Lock and issued its refresh call.
      const promiseA = tabA.refreshSession();
      await tabARefreshStarted.promise;

      // Start Tab B and wait until it is queued behind Tab A on the Web Lock.
      const promiseB = tabB.refreshSession();
      await tabBWaitingForLock.promise;

      // Allow Tab A to complete rotation and release the Web Lock.
      // Notice: deferredMessages are NOT flushed yet, so Tab B acquires the lock
      // strictly BEFORE receiving Tab A's BroadcastChannel message.
      tabARefreshGate.resolve();

      const [resA, resB] = await Promise.allSettled([promiseA, promiseB]);

      // Confirm BroadcastChannel message was still queued when both settled.
      assert.equal(deferredMessages.length, 1);

      assert.equal(resA.status, 'fulfilled');
      assert.equal(resA.value, 'access-async-2');
      assert.equal(resB.status, 'rejected');
      assert.equal(resB.reason.code, 'stale_refresh_token');

      assert.equal(refreshCalls, 1);
      assert.equal(familyRevoked, false);
      assert.equal(tabA.hasActiveSession(), true);
      assert.equal(tabAStorage.get(REFRESH_STORAGE_KEY), 'refresh-async-2');
      assert.equal(tabB.hasActiveSession(), false);
      assert.equal(tabBStorage.has(REFRESH_STORAGE_KEY), false);

      // Verify shared localStorage contains only non-reversible fingerprints.
      const persistedRaw = sharedLocalMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY);
      assert.equal(typeof persistedRaw, 'string');
      const persistedList = JSON.parse(persistedRaw);
      assert.equal(Array.isArray(persistedList), true);
      assert.equal(persistedList.length, 1);
      assert.equal(persistedRaw.includes('refresh-async-1'), false);
      assert.equal(persistedRaw.includes('refresh-async-2'), false);
      assert.equal(persistedRaw.includes('access-async-2'), false);

      // Now deliver the deferred BroadcastChannel message and confirm no raw token leakage.
      for (const deliver of deferredMessages.splice(0)) {
        deliver();
      }
      assert.equal(broadcastedPayloads.length, 1);
      const serialized = JSON.stringify(broadcastedPayloads[0]);
      assert.equal(serialized.includes('refresh-async-1'), false);
      assert.equal(serialized.includes('refresh-async-2'), false);
      assert.equal(serialized.includes('access-async-2'), false);
      assert.equal(broadcastedPayloads[0].type, 'token_rotated');
      assert.equal(typeof broadcastedPayloads[0].fingerprint, 'string');
    } finally {
      tabA?.clearAuthSession();
      tabA?.closeAuthSyncChannel();
      tabB?.clearAuthSession();
      tabB?.closeAuthSyncChannel();
      globalThis.BroadcastChannel = originalBroadcastChannel;
      globalThis.sessionStorage = originalSessionStorage;
      globalThis.localStorage = originalLocalStorage;
      if (originalNavigator === undefined) {
        delete globalThis.navigator;
      } else {
        Object.defineProperty(globalThis, 'navigator', {
          configurable: true,
          value: originalNavigator,
        });
      }
    }
  });

  it('fails closed when shared localStorage is unavailable, blocked, or unwritable', async () => {
    const originalLocalStorage = globalThis.localStorage;
    const failureModes = [
      { name: 'missing', storage: undefined, reload: 'ls-missing' },
      {
        name: 'blocked-read',
        storage: {
          getItem: () => {
            throw new Error('SecurityError');
          },
          setItem: () => {},
        },
        reload: 'ls-read-err',
      },
      {
        name: 'unwritable',
        storage: {
          getItem: () => null,
          setItem: () => {
            throw new Error('QuotaExceededError');
          },
        },
        reload: 'ls-write-err',
      },
    ];

    try {
      for (const mode of failureModes) {
        fetchCalls = [];
        globalThis.localStorage = mode.storage;
        sessionStorageMap.set(REFRESH_STORAGE_KEY, `refresh-${mode.reload}`);
        const mod = await import(`./authService.js?${mode.reload}=1`);
        try {
          mockFetchImpl = async () => {
            throw new Error(`Refresh must not be sent when localStorage is ${mode.name}`);
          };

          await assert.rejects(
            () => mod.refreshSession(),
            (err) => err.code === 'refresh_storage_unavailable',
            `${mode.name} must fail closed with refresh_storage_unavailable`
          );
          assert.equal(fetchCalls.length, 0);
          assert.equal(
            sessionStorageMap.get(REFRESH_STORAGE_KEY),
            `refresh-${mode.reload}`
          );
        } finally {
          mod.clearAuthSession();
          mod.closeAuthSyncChannel();
        }
      }
    } finally {
      globalThis.localStorage = originalLocalStorage;
    }
  });

  it('fails closed on corrupted localStorage fingerprint history without resetting it or sending a refresh request', async () => {
    const corruptPayloads = [
      { name: 'invalid-json', value: '{not-valid-json' },
      { name: 'empty-string', value: '' },
      { name: 'object-json', value: '{"fp":"abc"}' },
      { name: 'null-json', value: 'null' },
      { name: 'number-json', value: '42' },
      { name: 'string-json', value: '"abc"' },
      { name: 'array-with-non-string', value: '["valid-fp", 123]' },
      { name: 'array-with-empty-string', value: '["valid-fp", ""]' },
      { name: 'array-with-blank-string', value: '["valid-fp", "   "]' },
    ];

    for (const tc of corruptPayloads) {
      fetchCalls = [];
      storageMap.set(ROTATED_FINGERPRINTS_STORAGE_KEY, tc.value);
      const tokenValue = `refresh-corrupt-${tc.name}`;
      sessionStorageMap.set(REFRESH_STORAGE_KEY, tokenValue);
      const mod = await import(`./authService.js?corrupt=${tc.name}`);

      try {
        mockFetchImpl = async () => {
          throw new Error(`Refresh must not be sent when history is ${tc.name}`);
        };

        await assert.rejects(
          () => mod.refreshSession(),
          (err) => err.code === 'refresh_history_corrupted',
          `${tc.name} must fail closed with refresh_history_corrupted`
        );
        await assert.rejects(
          () => mod.getValidAccessToken(),
          (err) => err.code === 'refresh_history_corrupted',
          `${tc.name} getValidAccessToken must not silently create a new session`
        );
        assert.equal(fetchCalls.length, 0, `${tc.name} must send zero fetch requests`);
        assert.equal(
          storageMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY),
          tc.value,
          `${tc.name} must not silently reset or overwrite corrupted history`
        );
        assert.equal(
          sessionStorageMap.get(REFRESH_STORAGE_KEY),
          tokenValue,
          `${tc.name} must preserve stored refresh token`
        );
      } finally {
        mod.clearAuthSession();
        mod.closeAuthSyncChannel();
      }
    }
  });

  it('blocks an old inactive tab from replaying its original token after more than 20 rotations', async () => {
    const originalBroadcastChannel = globalThis.BroadcastChannel;
    const originalNavigator = globalThis.navigator;
    const originalSessionStorage = globalThis.sessionStorage;
    const originalLocalStorage = globalThis.localStorage;

    const makeStorage = (map) => ({
      getItem: (key) => map.get(key) ?? null,
      setItem: (key, value) => map.set(key, String(value)),
      removeItem: (key) => map.delete(key),
      clear: () => map.clear(),
    });

    const sharedLocalMap = new Map();
    const tabAStorage = new Map([[REFRESH_STORAGE_KEY, 'refresh-old-tab-0']]);
    const tabBStorage = new Map([[REFRESH_STORAGE_KEY, 'refresh-old-tab-0']]);
    const ROTATION_COUNT = 25;

    let lockChain = Promise.resolve();
    globalThis.BroadcastChannel = undefined;
    globalThis.localStorage = makeStorage(sharedLocalMap);
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        locks: {
          request: async (_name, _opts, fn) => {
            const prev = lockChain;
            let release;
            lockChain = new Promise((resolve) => {
              release = resolve;
            });
            await prev;
            try {
              return await fn();
            } finally {
              release();
            }
          },
        },
      },
    });

    let tabA;
    let tabB;
    try {
      globalThis.sessionStorage = makeStorage(tabAStorage);
      tabA = await import('./authService.js?oldtab=A');

      // Tab B is initialized with the same original token and stays inactive.
      globalThis.sessionStorage = makeStorage(tabBStorage);
      tabB = await import('./authService.js?oldtab=B');

      const consumedTokens = new Set();
      let familyRevoked = false;
      let refreshCalls = 0;

      mockFetchImpl = async (url, options) => {
        if (url.endsWith('/api/v1/auth/refresh')) {
          refreshCalls += 1;
          const body = JSON.parse(options.body);
          if (consumedTokens.has(body.refresh_token)) {
            familyRevoked = true;
            return jsonResponse({ detail: 'Refresh token reuse detected' }, 401);
          }
          consumedTokens.add(body.refresh_token);
          return jsonResponse(makeSessionPayload(`old-tab-${refreshCalls}`, 300), 200);
        }
        throw new Error(`Unexpected URL: ${url}`);
      };

      globalThis.sessionStorage = makeStorage(tabAStorage);
      for (let i = 0; i < ROTATION_COUNT; i += 1) {
        const access = await tabA.refreshSession();
        assert.equal(access, `access-old-tab-${i + 1}`);
      }
      assert.equal(refreshCalls, ROTATION_COUNT);
      assert.equal(tabAStorage.get(REFRESH_STORAGE_KEY), `refresh-old-tab-${ROTATION_COUNT}`);

      // Tab B wakes up later and tries to refresh with its original token.
      globalThis.sessionStorage = makeStorage(tabBStorage);
      await assert.rejects(
        () => tabB.refreshSession(),
        (err) => err.code === 'stale_refresh_token'
      );

      // No duplicate refresh request and no backend session-family revocation.
      assert.equal(refreshCalls, ROTATION_COUNT);
      assert.equal(familyRevoked, false);
      assert.equal(tabA.hasActiveSession(), true);
      assert.equal(tabB.hasActiveSession(), false);
      assert.equal(tabBStorage.has(REFRESH_STORAGE_KEY), false);

      const persistedRaw = sharedLocalMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY);
      const persistedList = JSON.parse(persistedRaw);
      assert.equal(persistedList.length, ROTATION_COUNT);
      assert.equal(persistedRaw.includes('refresh-old-tab-0'), false);
    } finally {
      tabA?.clearAuthSession();
      tabA?.closeAuthSyncChannel();
      tabB?.clearAuthSession();
      tabB?.closeAuthSyncChannel();
      globalThis.BroadcastChannel = originalBroadcastChannel;
      globalThis.sessionStorage = originalSessionStorage;
      globalThis.localStorage = originalLocalStorage;
      if (originalNavigator === undefined) {
        delete globalThis.navigator;
      } else {
        Object.defineProperty(globalThis, 'navigator', {
          configurable: true,
          value: originalNavigator,
        });
      }
    }
  });

  it('retains all rotated fingerprints without eviction beyond 20 entries and still detects the oldest', async () => {
    const TOTAL_ROTATIONS = 30;
    const originalSessionStorage = globalThis.sessionStorage;
    const makeStorage = (map) => ({
      getItem: (key) => map.get(key) ?? null,
      setItem: (key, value) => map.set(key, String(value)),
      removeItem: (key) => map.delete(key),
      clear: () => map.clear(),
    });

    const tabMap = new Map([[REFRESH_STORAGE_KEY, 'refresh-noevict-0']]);
    const staleTabMap = new Map([[REFRESH_STORAGE_KEY, 'refresh-noevict-0']]);
    let activeMod;
    let staleMod;

    try {
      globalThis.sessionStorage = makeStorage(tabMap);
      activeMod = await import('./authService.js?noevict=active');
      globalThis.sessionStorage = makeStorage(staleTabMap);
      staleMod = await import('./authService.js?noevict=stale');

      let step = 0;
      mockFetchImpl = async (url) => {
        if (url.endsWith('/api/v1/auth/refresh')) {
          step += 1;
          return jsonResponse(makeSessionPayload(`noevict-${step}`, 300), 200);
        }
        throw new Error(`Unexpected URL: ${url}`);
      };

      globalThis.sessionStorage = makeStorage(tabMap);
      for (let i = 0; i < TOTAL_ROTATIONS; i += 1) {
        await activeMod.refreshSession();
      }

      const raw = storageMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY);
      const list = JSON.parse(raw);
      assert.equal(list.length, TOTAL_ROTATIONS);
      assert.equal(new Set(list).size, TOTAL_ROTATIONS);
      assert.equal(raw.includes('refresh-noevict-0'), false);

      // Verify oldest fingerprint is still detected and blocks refresh without calling backend.
      fetchCalls = [];
      globalThis.sessionStorage = makeStorage(staleTabMap);
      await assert.rejects(
        () => staleMod.refreshSession(),
        (err) => err.code === 'stale_refresh_token'
      );
      assert.equal(fetchCalls.length, 0);
      assert.equal(JSON.parse(storageMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY)).length, TOTAL_ROTATIONS);
    } finally {
      activeMod?.clearAuthSession();
      activeMod?.closeAuthSyncChannel();
      staleMod?.clearAuthSession();
      staleMod?.closeAuthSyncChannel();
      globalThis.sessionStorage = originalSessionStorage;
    }
  });

  it('fails closed without evicting fingerprints or sending refresh when localStorage quota is exhausted', async () => {
    const originalLocalStorage = globalThis.localStorage;
    const quotaMap = new Map();
    let maxEntries = 1;

    globalThis.localStorage = {
      getItem: (key) => quotaMap.get(key) ?? null,
      setItem: (key, value) => {
        if (key === ROTATED_FINGERPRINTS_STORAGE_KEY) {
          const parsed = JSON.parse(value);
          if (parsed.length > maxEntries) {
            const err = new Error('QuotaExceededError');
            err.name = 'QuotaExceededError';
            throw err;
          }
        }
        quotaMap.set(key, String(value));
      },
      removeItem: (key) => quotaMap.delete(key),
      clear: () => quotaMap.clear(),
    };

    sessionStorageMap.set(REFRESH_STORAGE_KEY, 'refresh-quota-1');
    const mod = await import('./authService.js?quota=1');

    try {
      let refreshCalls = 0;
      mockFetchImpl = async (url) => {
        if (url.endsWith('/api/v1/auth/refresh')) {
          refreshCalls += 1;
          return jsonResponse(makeSessionPayload(`quota-${refreshCalls + 1}`, 300), 200);
        }
        throw new Error(`Unexpected URL: ${url}`);
      };

      // First rotation fits within quota.
      const t1 = await mod.refreshSession();
      assert.equal(t1, 'access-quota-2');
      assert.equal(refreshCalls, 1);
      const savedBeforeFailure = quotaMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY);
      assert.equal(JSON.parse(savedBeforeFailure).length, 1);

      // Second rotation exceeds quota and must fail closed WITHOUT dispatching fetch
      // and WITHOUT evicting the existing fingerprint.
      await assert.rejects(
        () => mod.refreshSession(),
        (err) => err.code === 'refresh_storage_unavailable'
      );
      assert.equal(refreshCalls, 1);
      assert.equal(quotaMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY), savedBeforeFailure);
      assert.equal(sessionStorageMap.get(REFRESH_STORAGE_KEY), 'refresh-quota-2');
    } finally {
      mod.clearAuthSession();
      mod.closeAuthSyncChannel();
      globalThis.localStorage = originalLocalStorage;
    }
  });

  it('prevents concurrent tabs from overwriting each other when reserving distinct fingerprints', async () => {
    const originalBroadcastChannel = globalThis.BroadcastChannel;
    const originalNavigator = globalThis.navigator;
    const originalSessionStorage = globalThis.sessionStorage;
    const originalLocalStorage = globalThis.localStorage;

    const deferred = () => {
      let resolve;
      let reject;
      const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };

    const lockWaiters = [];
    let lockHeld = false;
    const acquireLock = () => {
      if (!lockHeld) {
        lockHeld = true;
        return Promise.resolve();
      }
      const gate = deferred();
      lockWaiters.push(gate);
      return gate.promise;
    };
    const releaseLock = () => {
      const next = lockWaiters.shift();
      if (next) {
        next.resolve();
      } else {
        lockHeld = false;
      }
    };

    const makeStorage = (map) => ({
      getItem: (key) => map.get(key) ?? null,
      setItem: (key, value) => map.set(key, String(value)),
      removeItem: (key) => map.delete(key),
      clear: () => map.clear(),
    });

    const sharedLocalMap = new Map();
    const tabAStorage = new Map([[REFRESH_STORAGE_KEY, 'refresh-conc-A-1']]);
    const tabBStorage = new Map([[REFRESH_STORAGE_KEY, 'refresh-conc-B-1']]);
    const tabBWaiting = deferred();
    let lockRequests = 0;

    globalThis.BroadcastChannel = undefined;
    globalThis.localStorage = makeStorage(sharedLocalMap);
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        locks: {
          request: async (_name, _opts, fn) => {
            lockRequests += 1;
            const requestIndex = lockRequests;
            if (requestIndex === 2) {
              tabBWaiting.resolve();
            }
            await acquireLock();
            globalThis.sessionStorage = makeStorage(
              requestIndex === 1 ? tabAStorage : tabBStorage
            );
            try {
              return await fn();
            } finally {
              releaseLock();
            }
          },
        },
      },
    });

    let tabA;
    let tabB;
    try {
      globalThis.sessionStorage = makeStorage(tabAStorage);
      tabA = await import('./authService.js?conc=A');

      globalThis.sessionStorage = makeStorage(tabBStorage);
      tabB = await import('./authService.js?conc=B');

      const tabARefreshStarted = deferred();
      const tabAGate = deferred();
      let activeRefreshes = 0;
      let maxConcurrentRefreshes = 0;

      mockFetchImpl = async (url, options) => {
        if (url.endsWith('/api/v1/auth/refresh')) {
          activeRefreshes += 1;
          maxConcurrentRefreshes = Math.max(maxConcurrentRefreshes, activeRefreshes);
          const body = JSON.parse(options.body);
          try {
            if (body.refresh_token === 'refresh-conc-A-1') {
              tabARefreshStarted.resolve();
              await tabAGate.promise;
              return jsonResponse(makeSessionPayload('conc-A-2', 300), 200);
            }
            if (body.refresh_token === 'refresh-conc-B-1') {
              return jsonResponse(makeSessionPayload('conc-B-2', 300), 200);
            }
            throw new Error(`Unexpected token: ${body.refresh_token}`);
          } finally {
            activeRefreshes -= 1;
          }
        }
        throw new Error(`Unexpected URL: ${url}`);
      };

      const promiseA = tabA.refreshSession();
      await tabARefreshStarted.promise;

      const promiseB = tabB.refreshSession();
      await tabBWaiting.promise;

      tabAGate.resolve();
      const [resA, resB] = await Promise.all([promiseA, promiseB]);

      assert.equal(resA, 'access-conc-A-2');
      assert.equal(resB, 'access-conc-B-2');
      // Exclusive Web Lock ensured only one refresh ran at a time.
      assert.equal(maxConcurrentRefreshes, 1);

      // Both tabs' fingerprints must be retained in shared localStorage.
      const persistedRaw = sharedLocalMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY);
      const persistedList = JSON.parse(persistedRaw);
      assert.equal(persistedList.length, 2);
      assert.equal(new Set(persistedList).size, 2);
      assert.equal(persistedRaw.includes('refresh-conc-A-1'), false);
      assert.equal(persistedRaw.includes('refresh-conc-B-1'), false);
    } finally {
      tabA?.clearAuthSession();
      tabA?.closeAuthSyncChannel();
      tabB?.clearAuthSession();
      tabB?.closeAuthSyncChannel();
      globalThis.BroadcastChannel = originalBroadcastChannel;
      globalThis.sessionStorage = originalSessionStorage;
      globalThis.localStorage = originalLocalStorage;
      if (originalNavigator === undefined) {
        delete globalThis.navigator;
      } else {
        Object.defineProperty(globalThis, 'navigator', {
          configurable: true,
          value: originalNavigator,
        });
      }
    }
  });

  it('fails closed on post-rotation localStorage write failure and prevents Tab B from replaying the consumed token', async () => {
    const originalBroadcastChannel = globalThis.BroadcastChannel;
    const originalNavigator = globalThis.navigator;
    const originalSessionStorage = globalThis.sessionStorage;
    const originalLocalStorage = globalThis.localStorage;

    const channels = [];
    const broadcastedPayloads = [];
    const deferredMessages = [];

    class DeferredBroadcastChannel {
      constructor(name) {
        this.name = name;
        this.listeners = [];
        channels.push(this);
      }
      addEventListener(type, fn) {
        if (type === 'message') this.listeners.push(fn);
      }
      removeEventListener(type, fn) {
        this.listeners = this.listeners.filter((l) => l !== fn);
      }
      postMessage(data) {
        broadcastedPayloads.push(data);
        for (const ch of channels) {
          if (ch !== this && ch.name === this.name) {
            for (const fn of ch.listeners) {
              deferredMessages.push(() => fn({ data }));
            }
          }
        }
      }
      close() {}
    }

    const deferred = () => {
      let resolve;
      let reject;
      const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };

    const lockWaiters = [];
    let lockHeld = false;
    const acquireLock = () => {
      if (!lockHeld) {
        lockHeld = true;
        return Promise.resolve();
      }
      const gate = deferred();
      lockWaiters.push(gate);
      return gate.promise;
    };
    const releaseLock = () => {
      const next = lockWaiters.shift();
      if (next) {
        next.resolve();
      } else {
        lockHeld = false;
      }
    };

    const tabBWaitingForLock = deferred();
    let lockRequests = 0;

    const makeStorage = (map) => ({
      getItem: (key) => map.get(key) ?? null,
      setItem: (key, value) => map.set(key, String(value)),
      removeItem: (key) => map.delete(key),
      clear: () => map.clear(),
    });

    const tabAStorage = new Map([[REFRESH_STORAGE_KEY, 'refresh-postfail-1']]);
    const tabBStorage = new Map([[REFRESH_STORAGE_KEY, 'refresh-postfail-1']]);

    globalThis.BroadcastChannel = DeferredBroadcastChannel;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        locks: {
          request: async (_name, _opts, fn) => {
            lockRequests += 1;
            const requestIndex = lockRequests;
            if (requestIndex === 2) {
              tabBWaitingForLock.resolve();
            }
            await acquireLock();
            globalThis.sessionStorage = makeStorage(
              requestIndex === 1 ? tabAStorage : tabBStorage
            );
            try {
              return await fn();
            } finally {
              releaseLock();
            }
          },
        },
      },
    });

    const sharedLocalMap = new Map();
    let preflightWriteCount = 0;
    let postRotationWriteAttempts = 0;
    let failPostRotationWrites = false;

    globalThis.localStorage = {
      getItem: (key) => sharedLocalMap.get(key) ?? null,
      setItem: (key, value) => {
        if (failPostRotationWrites && key === ROTATED_FINGERPRINTS_STORAGE_KEY) {
          postRotationWriteAttempts += 1;
          throw new Error('QuotaExceededError');
        }
        if (key === ROTATED_FINGERPRINTS_STORAGE_KEY) {
          preflightWriteCount += 1;
        }
        sharedLocalMap.set(key, String(value));
      },
      removeItem: (key) => sharedLocalMap.delete(key),
      clear: () => sharedLocalMap.clear(),
    };

    let tabA;
    let tabB;
    try {
      globalThis.sessionStorage = makeStorage(tabAStorage);
      tabA = await import('./authService.js?postfail=A');

      globalThis.sessionStorage = makeStorage(tabBStorage);
      tabB = await import('./authService.js?postfail=B');

      const consumedTokens = new Set();
      let familyRevoked = false;
      let refreshCalls = 0;
      const tabARefreshStarted = deferred();
      const tabARefreshGate = deferred();

      mockFetchImpl = async (url, options) => {
        if (url.endsWith('/api/v1/auth/refresh')) {
          refreshCalls += 1;
          const body = JSON.parse(options.body);
          if (consumedTokens.has(body.refresh_token)) {
            familyRevoked = true;
            return jsonResponse({ detail: 'Refresh token reuse detected' }, 401);
          }
          tabARefreshStarted.resolve();
          await tabARefreshGate.promise;
          // Backend has now consumed the old token and issued a new one.
          consumedTokens.add(body.refresh_token);
          // Simulate localStorage becoming unwritable immediately AFTER rotation.
          failPostRotationWrites = true;
          return jsonResponse(makeSessionPayload('postfail-2', 300), 200);
        }
        throw new Error(`Unexpected URL: ${url}`);
      };

      const promiseA = tabA.refreshSession();
      await tabARefreshStarted.promise;

      const promiseB = tabB.refreshSession();
      await tabBWaitingForLock.promise;

      tabARefreshGate.resolve();
      const [resA, resB] = await Promise.allSettled([promiseA, promiseB]);

      // Confirm this test exercised the POST-rotation write failure (not pre-flight).
      assert.equal(preflightWriteCount, 1);
      assert.equal(postRotationWriteAttempts, 1);

      // BroadcastChannel message has NOT been delivered yet when both tabs settle.
      assert.equal(deferredMessages.length, 1);

      // Tab A MUST fail closed instead of silently returning access-postfail-2.
      assert.equal(resA.status, 'rejected');
      assert.equal(resA.reason.code, 'refresh_storage_unavailable');
      assert.equal(tabA.hasActiveSession(), true);
      assert.equal(tabAStorage.get(REFRESH_STORAGE_KEY), 'refresh-postfail-2');

      // Tab B MUST reject with stale_refresh_token and MUST NOT replay refresh-postfail-1.
      assert.equal(resB.status, 'rejected');
      assert.equal(resB.reason.code, 'stale_refresh_token');
      assert.equal(tabB.hasActiveSession(), false);
      assert.equal(tabBStorage.has(REFRESH_STORAGE_KEY), false);

      // Zero duplicate refresh requests and no backend family revocation.
      assert.equal(refreshCalls, 1);
      assert.equal(familyRevoked, false);

      // Shared localStorage holds only the non-reversible fingerprint.
      const persistedRaw = sharedLocalMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY);
      assert.equal(typeof persistedRaw, 'string');
      const persistedList = JSON.parse(persistedRaw);
      assert.equal(Array.isArray(persistedList), true);
      assert.equal(persistedList.length, 1);
      assert.equal(persistedRaw.includes('refresh-postfail-1'), false);
      assert.equal(persistedRaw.includes('refresh-postfail-2'), false);
      assert.equal(persistedRaw.includes('access-postfail-2'), false);

      // Deliver deferred broadcast and confirm no raw token leakage.
      for (const deliver of deferredMessages.splice(0)) {
        deliver();
      }
      assert.equal(broadcastedPayloads.length, 1);
      const serialized = JSON.stringify(broadcastedPayloads[0]);
      assert.equal(serialized.includes('refresh-postfail-1'), false);
      assert.equal(serialized.includes('refresh-postfail-2'), false);
      assert.equal(serialized.includes('access-postfail-2'), false);
    } finally {
      tabA?.clearAuthSession();
      tabA?.closeAuthSyncChannel();
      tabB?.clearAuthSession();
      tabB?.closeAuthSyncChannel();
      globalThis.BroadcastChannel = originalBroadcastChannel;
      globalThis.sessionStorage = originalSessionStorage;
      globalThis.localStorage = originalLocalStorage;
      if (originalNavigator === undefined) {
        delete globalThis.navigator;
      } else {
        Object.defineProperty(globalThis, 'navigator', {
          configurable: true,
          value: originalNavigator,
        });
      }
    }
  });

  for (const scenario of [
    {
      name: 'timeout after backend consumption',
      key: 'timeout',
      failAfterConsume: () => {
        const abortErr = new Error('aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      },
      assertTabAError: (err) => err.code === 'timeout',
    },
    {
      name: 'network failure after backend consumption',
      key: 'network',
      failAfterConsume: () => {
        throw new TypeError('Failed to fetch');
      },
      assertTabAError: (err) => err.code === 'network',
    },
    {
      name: 'malformed/truncated 200 response after backend consumption',
      key: 'parse',
      failAfterConsume: () =>
        new Response('{"access_token":"truncated', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      assertTabAError: (err) => err.code === 'parse',
    },
    {
      name: 'HTTP 503 after backend consumption',
      key: 'http503',
      failAfterConsume: () =>
        jsonResponse({ detail: 'Service unavailable' }, 503),
      assertTabAError: (err) => err.code === 'http' && err.status === 503,
    },
  ]) {
    it(`preserves fingerprint reservation and blocks Tab B replay on ${scenario.name}`, async () => {
      const originalBroadcastChannel = globalThis.BroadcastChannel;
      const originalNavigator = globalThis.navigator;
      const originalSessionStorage = globalThis.sessionStorage;
      const originalLocalStorage = globalThis.localStorage;

      const channels = [];
      const deferredMessages = [];

      class DeferredBroadcastChannel {
        constructor(name) {
          this.name = name;
          this.listeners = [];
          channels.push(this);
        }
        addEventListener(type, fn) {
          if (type === 'message') this.listeners.push(fn);
        }
        removeEventListener(type, fn) {
          this.listeners = this.listeners.filter((l) => l !== fn);
        }
        postMessage(data) {
          for (const ch of channels) {
            if (ch !== this && ch.name === this.name) {
              for (const fn of ch.listeners) {
                deferredMessages.push(() => fn({ data }));
              }
            }
          }
        }
        close() {}
      }

      const deferred = () => {
        let resolve;
        let reject;
        const promise = new Promise((res, rej) => {
          resolve = res;
          reject = rej;
        });
        return { promise, resolve, reject };
      };

      const lockWaiters = [];
      let lockHeld = false;
      const acquireLock = () => {
        if (!lockHeld) {
          lockHeld = true;
          return Promise.resolve();
        }
        const gate = deferred();
        lockWaiters.push(gate);
        return gate.promise;
      };
      const releaseLock = () => {
        const next = lockWaiters.shift();
        if (next) {
          next.resolve();
        } else {
          lockHeld = false;
        }
      };

      const tabBWaitingForLock = deferred();
      let lockRequests = 0;

      const makeStorage = (map) => ({
        getItem: (key) => map.get(key) ?? null,
        setItem: (key, value) => map.set(key, String(value)),
        removeItem: (key) => map.delete(key),
        clear: () => map.clear(),
      });

      const sharedToken = `refresh-ambig-${scenario.key}-1`;
      const tabAStorage = new Map([[REFRESH_STORAGE_KEY, sharedToken]]);
      const tabBStorage = new Map([[REFRESH_STORAGE_KEY, sharedToken]]);
      const sharedLocalMap = new Map();

      globalThis.BroadcastChannel = DeferredBroadcastChannel;
      globalThis.localStorage = makeStorage(sharedLocalMap);
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: {
          locks: {
            request: async (_name, _opts, fn) => {
              lockRequests += 1;
              const requestIndex = lockRequests;
              if (requestIndex === 2) {
                tabBWaitingForLock.resolve();
              }
              await acquireLock();
              globalThis.sessionStorage = makeStorage(
                requestIndex === 1 ? tabAStorage : tabBStorage
              );
              try {
                return await fn();
              } finally {
                releaseLock();
              }
            },
          },
        },
      });

      let tabA;
      let tabB;
      try {
        globalThis.sessionStorage = makeStorage(tabAStorage);
        tabA = await import(`./authService.js?ambig=${scenario.key}&tab=A`);

        globalThis.sessionStorage = makeStorage(tabBStorage);
        tabB = await import(`./authService.js?ambig=${scenario.key}&tab=B`);

        const consumedTokens = new Set();
        let familyRevoked = false;
        let refreshCalls = 0;
        const tabARefreshStarted = deferred();
        const tabARefreshGate = deferred();

        mockFetchImpl = async (url, options) => {
          if (url.endsWith('/api/v1/auth/refresh')) {
            refreshCalls += 1;
            const body = JSON.parse(options.body);
            if (consumedTokens.has(body.refresh_token)) {
              familyRevoked = true;
              return jsonResponse({ detail: 'Refresh token reuse detected' }, 401);
            }
            tabARefreshStarted.resolve();
            await tabARefreshGate.promise;
            // Backend MUST mark the old token as consumed BEFORE the response fails.
            consumedTokens.add(body.refresh_token);
            return scenario.failAfterConsume();
          }
          throw new Error(`Unexpected URL: ${url}`);
        };

        const promiseA = tabA.refreshSession();
        await tabARefreshStarted.promise;

        const promiseB = tabB.refreshSession();
        await tabBWaitingForLock.promise;

        tabARefreshGate.resolve();
        const [resA, resB] = await Promise.allSettled([promiseA, promiseB]);

        // BroadcastChannel has not delivered anything before Tab B acquired the lock.
        assert.equal(deferredMessages.length, 0);

        // Tab A surfaces the ambiguous error.
        assert.equal(resA.status, 'rejected');
        assert.equal(
          scenario.assertTabAError(resA.reason),
          true,
          `Unexpected Tab A error: ${resA.reason?.code} / ${resA.reason?.status}`
        );

        // Tab B MUST reject with stale_refresh_token and MUST NOT replay the old token.
        assert.equal(resB.status, 'rejected');
        assert.equal(resB.reason.code, 'stale_refresh_token');
        assert.equal(tabB.hasActiveSession(), false);
        assert.equal(tabBStorage.has(REFRESH_STORAGE_KEY), false);

        // Only Tab A contacted the backend; token family was NOT revoked.
        assert.equal(refreshCalls, 1);
        assert.equal(consumedTokens.has(sharedToken), true);
        assert.equal(familyRevoked, false);

        // Fingerprint reservation remains in shared localStorage with no raw token leakage.
        const persistedRaw = sharedLocalMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY);
        assert.equal(typeof persistedRaw, 'string');
        const persistedList = JSON.parse(persistedRaw);
        assert.equal(Array.isArray(persistedList), true);
        assert.equal(persistedList.length, 1);
        assert.equal(persistedRaw.includes(sharedToken), false);
      } finally {
        tabA?.clearAuthSession();
        tabA?.closeAuthSyncChannel();
        tabB?.clearAuthSession();
        tabB?.closeAuthSyncChannel();
        globalThis.BroadcastChannel = originalBroadcastChannel;
        globalThis.sessionStorage = originalSessionStorage;
        globalThis.localStorage = originalLocalStorage;
        if (originalNavigator === undefined) {
          delete globalThis.navigator;
        } else {
          Object.defineProperty(globalThis, 'navigator', {
            configurable: true,
            value: originalNavigator,
          });
        }
      }
    });
  }
});

describe('refresh safety without Web Locks API', () => {
  it('fails closed without sending unlocked refresh requests or wiping stored token', async () => {
    const originalNavigator = globalThis.navigator;

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {},
    });

    try {
      sessionStorageMap.set(REFRESH_STORAGE_KEY, 'refresh-no-lock');
      const noLockAuth = await import('./authService.js?nolock=1');
      try {
        mockFetchImpl = async () => {
          throw new Error('No fetch request should be sent without Web Locks API');
        };

        const [r1, r2] = await Promise.allSettled([
          noLockAuth.refreshSession(),
          noLockAuth.refreshSession(),
        ]);

        assert.equal(r1.status, 'rejected');
        assert.equal(r2.status, 'rejected');
        assert.equal(r1.reason.code, 'refresh_lock_unavailable');
        assert.equal(r2.reason.code, 'refresh_lock_unavailable');
        assert.equal(fetchCalls.length, 0);
        assert.equal(sessionStorageMap.get(REFRESH_STORAGE_KEY), 'refresh-no-lock');

        // getValidAccessToken must NOT silently create a new session.
        await assert.rejects(
          () => noLockAuth.getValidAccessToken(),
          (err) => err.code === 'refresh_lock_unavailable'
        );
        assert.equal(fetchCalls.length, 0);
        assert.equal(sessionStorageMap.get(REFRESH_STORAGE_KEY), 'refresh-no-lock');
      } finally {
        noLockAuth.clearAuthSession();
        noLockAuth.closeAuthSyncChannel();
      }
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: originalNavigator,
      });
    }
  });

  it('returns still-valid in-memory access token if expiring soon and Web Locks is unavailable', async () => {
    const originalNavigator = globalThis.navigator;

    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('exp-nolock', 10), 201);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {},
    });

    try {
      const token = await getValidAccessToken();
      assert.equal(token, 'access-exp-nolock');
      assert.equal(sessionStorageMap.get(REFRESH_STORAGE_KEY), 'refresh-exp-nolock');
      const refreshCalls = fetchCalls.filter((c) => c.url.endsWith('/api/v1/auth/refresh'));
      assert.equal(refreshCalls.length, 0);
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: originalNavigator,
      });
    }
  });

  it('prevents two independent duplicated tabs from sending refresh requests when Web Locks API is unavailable', async () => {
    const authModuleUrl = new URL('./authService.js', import.meta.url).href;
    const channelName = 'cybershield_auth_sync';
    const observedBroadcasts = [];
    const observerChannel =
      typeof globalThis.BroadcastChannel === 'function'
        ? new globalThis.BroadcastChannel(channelName)
        : null;
    const onBroadcast = (event) => observedBroadcasts.push(event.data);
    observerChannel?.addEventListener?.('message', onBroadcast);

    // Run each simulated tab in its own Node.js Worker so each tab has a
    // genuinely separate globalThis, sessionStorage, navigator, and module graph.
    const workerScript = `
      import { parentPort, workerData } from 'node:worker_threads';

      const storageMap = new Map([[workerData.storageKey, workerData.initialToken]]);
      globalThis.sessionStorage = {
        getItem: (key) => storageMap.get(key) ?? null,
        setItem: (key, value) => storageMap.set(key, String(value)),
        removeItem: (key) => storageMap.delete(key),
        clear: () => storageMap.clear(),
      };
      globalThis.localStorage = {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
        clear: () => {},
      };
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: {},
      });

      const fetchUrls = [];
      globalThis.fetch = async (url) => {
        fetchUrls.push(String(url));
        throw new Error('No fetch request should be sent without Web Locks API');
      };

      const auth = await import(workerData.authModuleUrl);

      parentPort.on('message', async (msg) => {
        if (msg !== 'go') return;
        let outcome;
        try {
          await auth.refreshSession();
          outcome = { status: 'fulfilled' };
        } catch (err) {
          outcome = { status: 'rejected', code: err?.code ?? null, message: err?.message ?? '' };
        }

        const storedTokenAfter = storageMap.get(workerData.storageKey) ?? null;
        const refreshCalls = fetchUrls.filter((u) => u.endsWith('/api/v1/auth/refresh')).length;

        try {
          auth.clearAuthSession();
          auth.closeAuthSyncChannel();
        } finally {
          parentPort.postMessage({
            tab: workerData.tab,
            outcome,
            fetchCount: fetchUrls.length,
            refreshCalls,
            storedTokenAfter,
          });
        }
      });

      parentPort.postMessage({ ready: true, tab: workerData.tab });
    `;

    const workers = [];
    const spawnTab = (tabName) =>
      new Promise((resolveReady, rejectReady) => {
        const worker = new Worker(workerScript, {
          eval: true,
          workerData: {
            tab: tabName,
            authModuleUrl,
            storageKey: REFRESH_STORAGE_KEY,
            initialToken: 'refresh-dup-nolock',
          },
        });
        workers.push(worker);

        let settledReady = false;
        let settledResult = false;
        let resolveResult;
        let rejectResult;

        const resultPromise = new Promise((resolve, reject) => {
          resolveResult = resolve;
          rejectResult = reject;
        });

        const fail = (err) => {
          if (!settledReady) {
            settledReady = true;
            rejectReady(err);
          }
          if (!settledResult) {
            settledResult = true;
            rejectResult(err);
          }
        };

        worker.on('message', (msg) => {
          if (msg?.ready) {
            if (!settledReady) {
              settledReady = true;
              resolveReady({ worker, resultPromise });
            }
          } else if (!settledResult) {
            settledResult = true;
            resolveResult(msg);
          }
        });

        worker.on('error', (err) => {
          fail(err);
        });

        worker.on('exit', (code) => {
          if (!settledResult) {
            fail(
              new Error(
                `Worker tab ${tabName} exited unexpectedly before reporting result (exit code ${code})`
              )
            );
          }
        });
      });

    try {
      const [tabA, tabB] = await Promise.all([spawnTab('A'), spawnTab('B')]);

      // Start both tabs' refreshSession() calls concurrently.
      tabA.worker.postMessage('go');
      tabB.worker.postMessage('go');

      const [resA, resB] = await Promise.all([tabA.resultPromise, tabB.resultPromise]);

      for (const res of [resA, resB]) {
        assert.equal(res.outcome.status, 'rejected', `Tab ${res.tab} must reject`);
        assert.equal(
          res.outcome.code,
          'refresh_lock_unavailable',
          `Tab ${res.tab} must reject with refresh_lock_unavailable`
        );
        assert.equal(res.refreshCalls, 0, `Tab ${res.tab} must send zero refresh requests`);
        assert.equal(res.fetchCount, 0, `Tab ${res.tab} must send zero fetch requests`);
        assert.equal(
          res.storedTokenAfter,
          'refresh-dup-nolock',
          `Tab ${res.tab} must preserve its own stored refresh token`
        );
      }

      // Neither worker performed a refresh, so zero broadcasts should occur.
      assert.equal(observedBroadcasts.length, 0);
      // No raw refresh token may be broadcast across threads/tabs.
      const serialized = JSON.stringify(observedBroadcasts);
      assert.equal(serialized.includes('refresh-dup-nolock'), false);
    } finally {
      observerChannel?.removeEventListener?.('message', onBroadcast);
      observerChannel?.close?.();
      await Promise.allSettled(workers.map((w) => w.terminate()));
    }
  });
});

describe('BroadcastChannel cleanup', () => {
  it('closes the module-level BroadcastChannel, detaches its listener, and is idempotent', async () => {
    const originalBroadcastChannel = globalThis.BroadcastChannel;
    let closeCount = 0;
    let addedCount = 0;
    let removedCount = 0;
    let unrefCalled = false;

    class TrackedBroadcastChannel {
      addEventListener() {
        addedCount += 1;
      }
      removeEventListener() {
        removedCount += 1;
      }
      postMessage() {}
      unref() {
        unrefCalled = true;
      }
      close() {
        closeCount += 1;
      }
    }

    globalThis.BroadcastChannel = TrackedBroadcastChannel;
    try {
      const trackedAuth = await import('./authService.js?cleanup=1');
      assert.equal(addedCount, 1);
      assert.equal(unrefCalled, true);

      trackedAuth.closeAuthSyncChannel();
      trackedAuth.closeAuthSyncChannel();

      assert.equal(removedCount, 1);
      assert.equal(closeCount, 1);
      trackedAuth.clearAuthSession();
    } finally {
      globalThis.BroadcastChannel = originalBroadcastChannel;
    }
  });
});

describe('non-consuming transient refresh failure retry safety', () => {
  it('retries successfully after HTTP 429 without creating a new installation session', async () => {
    clearAuthSession();
    storageMap.delete(ROTATED_FINGERPRINTS_STORAGE_KEY);
    let refreshAttempt = 0;

    mockFetchImpl = async (url, options) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('retry429', 300), 201);
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        refreshAttempt += 1;
        assert.deepEqual(JSON.parse(options.body), { refresh_token: 'refresh-retry429' });
        if (refreshAttempt === 1) {
          return jsonResponse({ detail: 'Too many requests. Please wait before trying again.' }, 429);
        }
        return jsonResponse({
          installation_id: 'inst-retry429',
          access_token: 'access-retry429-rotated',
          refresh_token: 'refresh-retry429-rotated',
          token_type: 'Bearer',
          expires_in: 900,
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    assert.equal(getInstallationId(), 'inst-retry429');

    await assert.rejects(() => refreshSession(), (err) => err.status === 429);
    assert.equal(hasActiveSession(), true);
    assert.equal(
      storageMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY),
      JSON.stringify([]),
      '429 reservation must be released so the unconsumed token can retry'
    );

    const rotatedAccess = await refreshSession();
    assert.equal(rotatedAccess, 'access-retry429-rotated');
    assert.equal(getInstallationId(), 'inst-retry429');
    assert.equal(fetchCalls.filter((c) => c.url.endsWith('/api/v1/auth/session')).length, 1);
    assert.equal(refreshAttempt, 2);
  });

  it('keeps reservation and blocks replay on backend-style HTTP 503', async () => {
    clearAuthSession();
    storageMap.delete(ROTATED_FINGERPRINTS_STORAGE_KEY);
    let refreshAttempt = 0;

    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('retry503', 300), 201);
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        refreshAttempt += 1;
        return jsonResponse(
          { detail: 'Authentication service is temporarily unavailable.' },
          503
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    await assert.rejects(() => refreshSession(), (err) => err.status === 503);
    assert.equal(refreshAttempt, 1);
    assert.equal(
      JSON.parse(storageMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY) || '[]').length,
      1,
      'backend-style 503 is ambiguous and must preserve the reservation'
    );

    // Subsequent retry MUST fail closed with stale_refresh_token and not hit the backend.
    await assert.rejects(() => refreshSession(), (err) => err.code === 'stale_refresh_token');
    assert.equal(refreshAttempt, 1);
    assert.equal(hasActiveSession(), false);
  });

  it('keeps reservation and blocks retry on ambiguous proxy/generic HTTP 503', async () => {
    clearAuthSession();
    storageMap.delete(ROTATED_FINGERPRINTS_STORAGE_KEY);
    let refreshAttempt = 0;

    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('ambig503', 300), 201);
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        refreshAttempt += 1;
        return jsonResponse({ detail: 'Service unavailable' }, 503);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    await assert.rejects(() => refreshSession(), (err) => err.status === 503);
    assert.equal(refreshAttempt, 1);

    // Retry MUST fail closed with stale_refresh_token because generic 503 is ambiguous.
    await assert.rejects(() => refreshSession(), (err) => err.code === 'stale_refresh_token');
    assert.equal(refreshAttempt, 1);
    assert.equal(hasActiveSession(), false);
  });

  it('skips reservation and fetch while offline and retries cleanly once online', async () => {
    clearAuthSession();
    storageMap.delete(ROTATED_FINGERPRINTS_STORAGE_KEY);
    const originalOnLineDesc = Object.getOwnPropertyDescriptor(globalThis.navigator, 'onLine');
    let online = false;
    Object.defineProperty(globalThis.navigator, 'onLine', {
      configurable: true,
      get: () => online,
    });

    try {
      let refreshAttempt = 0;
      mockFetchImpl = async (url) => {
        if (url.endsWith('/api/v1/auth/session')) {
          return jsonResponse(makeSessionPayload('offline1', 300), 201);
        }
        if (url.endsWith('/api/v1/auth/refresh')) {
          refreshAttempt += 1;
          return jsonResponse({
            installation_id: 'inst-offline1',
            access_token: 'access-offline1-rotated',
            refresh_token: 'refresh-offline1-rotated',
            token_type: 'Bearer',
            expires_in: 900,
          });
        }
        throw new Error(`Unexpected URL: ${url}`);
      };

      online = true;
      await createSession();

      // Drop offline before refresh is dispatched.
      online = false;
      await assert.rejects(() => refreshSession(), (err) => err.code === 'network');
      assert.equal(refreshAttempt, 0);
      assert.equal(storageMap.has(ROTATED_FINGERPRINTS_STORAGE_KEY), false);
      assert.equal(hasActiveSession(), true);

      // Reconnect and retry; same session rotates cleanly.
      online = true;
      const rotated = await refreshSession();
      assert.equal(rotated, 'access-offline1-rotated');
      assert.equal(getInstallationId(), 'inst-offline1');
      assert.equal(refreshAttempt, 1);
    } finally {
      if (originalOnLineDesc) {
        Object.defineProperty(globalThis.navigator, 'onLine', originalOnLineDesc);
      } else {
        delete globalThis.navigator.onLine;
      }
    }
  });

  it('keeps reservation on post-429 logout race and on refresh reuse 401', async () => {
    clearAuthSession();
    storageMap.delete(ROTATED_FINGERPRINTS_STORAGE_KEY);
    let resolve429;

    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('race429', 300), 201);
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        return new Promise((resolve) => {
          resolve429 = () => resolve(jsonResponse({ detail: 'Too many requests' }, 429));
        });
      }
      if (url.endsWith('/api/v1/auth/logout')) {
        return jsonResponse({ success: true }, 200);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    const pendingRefresh = refreshSession();
    await new Promise((r) => setTimeout(r, 10));
    await logout();
    resolve429();

    await assert.rejects(() => pendingRefresh, (err) => err.status === 429);
    const afterLogout = JSON.parse(storageMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY) || '[]');
    assert.equal(afterLogout.length, 1, 'reservation must stay intact after mid-flight logout');

    // Also verify 401 reuse detection preserves reservation and clears session.
    storageMap.delete(ROTATED_FINGERPRINTS_STORAGE_KEY);
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('reuse401', 300), 201);
      }
      return jsonResponse(
        { detail: 'Refresh token reuse detected. Please create a new session.' },
        401
      );
    };
    await createSession();
    await assert.rejects(() => refreshSession(), (err) => err.status === 401);
    assert.equal(hasActiveSession(), false);
    assert.equal(JSON.parse(storageMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY)).length, 1);
  });

  it('recovers session after reload on getValidAccessToken when 429 is followed by 200', async () => {
    const originalSessionStorage = globalThis.sessionStorage;
    const reloadMap = new Map([[REFRESH_STORAGE_KEY, 'refresh-reload-429']]);
    globalThis.sessionStorage = {
      getItem: (k) => (reloadMap.has(k) ? reloadMap.get(k) : null),
      setItem: (k, v) => reloadMap.set(k, String(v)),
      removeItem: (k) => reloadMap.delete(k),
      clear: () => reloadMap.clear(),
    };
    storageMap.delete(ROTATED_FINGERPRINTS_STORAGE_KEY);

    let sessionCreates = 0;
    let refreshCalls = 0;
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        sessionCreates += 1;
        return jsonResponse(makeSessionPayload('unexpected-new', 300), 201);
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        refreshCalls += 1;
        if (refreshCalls === 1) {
          return jsonResponse({ detail: 'Too many requests' }, 429);
        }
        return jsonResponse({
          installation_id: 'install-reload-429',
          access_token: 'access-reload-429',
          refresh_token: 'refresh-reload-429-next',
          token_type: 'Bearer',
          expires_in: 900,
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const reloaded = await import('./authService.js?retry429reload=1');
    try {
      await assert.rejects(() => reloaded.getValidAccessToken(), (err) => err.status === 429);
      const token = await reloaded.getValidAccessToken();
      assert.equal(token, 'access-reload-429');
      assert.equal(reloaded.getInstallationId(), 'install-reload-429');
      assert.equal(sessionCreates, 0);
      assert.equal(refreshCalls, 2);
    } finally {
      reloaded.clearAuthSession();
      reloaded.closeAuthSyncChannel();
      globalThis.sessionStorage = originalSessionStorage;
    }
  });

  it('fails closed without masking 429 if releasing reservation fails due to storage error', async () => {
    clearAuthSession();
    storageMap.delete(ROTATED_FINGERPRINTS_STORAGE_KEY);
    const originalSetItem = globalThis.localStorage.setItem;
    let writeCount = 0;

    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('releasefail', 300), 201);
      }
      return jsonResponse({ detail: 'Too many requests' }, 429);
    };

    await createSession();
    globalThis.localStorage.setItem = (k, v) => {
      if (k === ROTATED_FINGERPRINTS_STORAGE_KEY) {
        writeCount += 1;
        if (writeCount === 2) {
          throw new Error('QuotaExceededError');
        }
      }
      return originalSetItem.call(globalThis.localStorage, k, v);
    };

    try {
      await assert.rejects(() => refreshSession(), (err) => err.status === 429);
    } finally {
      globalThis.localStorage.setItem = originalSetItem;
    }

    // Because rollback failed, the reservation remains (fail closed).
    const persisted = JSON.parse(storageMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY) || '[]');
    assert.equal(persisted.length, 1);
  });
});

describe('SHA-256 fingerprint security and legacy migration (Medium #2)', () => {
  function legacyHashForTest(token) {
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

  async function sha256HexForTest(token) {
    const digest = await globalThis.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(token)
    );
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  it('persists 64-char SHA-256 hex digest with <= 90-day expiry metadata', async () => {
    clearAuthSession();
    storageMap.delete(ROTATED_FINGERPRINTS_STORAGE_KEY);
    const beforeMs = Date.now();
    const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('sha256t', 300), 201);
      }
      return jsonResponse({
        installation_id: 'inst-sha256t',
        access_token: 'access-sha256t-2',
        refresh_token: 'refresh-sha256t-2',
        token_type: 'Bearer',
        expires_in: 900,
      });
    };

    await createSession();
    await refreshSession();

    const expectedFp = await sha256HexForTest('refresh-sha256t');
    const raw = storageMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY);
    const entries = JSON.parse(raw);

    assert.equal(entries.length, 1);
    assert.equal(entries[0].fp, expectedFp);
    assert.match(entries[0].fp, /^[0-9a-f]{64}$/);
    assert.equal(raw.includes('refresh-sha256t'), false);
    assert.ok(entries[0].exp >= beforeMs + NINETY_DAYS_MS - 5000);
    assert.ok(entries[0].exp <= Date.now() + NINETY_DAYS_MS + 5000);
  });

  it('recognizes legacy 64-bit string fingerprints and migrates them without dropping unexpired entries', async () => {
    const legacyToken = 'refresh-legacy-old-1';
    const legacyFp = legacyHashForTest(legacyToken);

    // 1. Direct replay against legacy string entry MUST fail closed without hitting backend.
    storageMap.set(ROTATED_FINGERPRINTS_STORAGE_KEY, JSON.stringify([legacyFp]));
    const originalSessionStorage = globalThis.sessionStorage;
    const legacyTabMap = new Map([[REFRESH_STORAGE_KEY, legacyToken]]);
    globalThis.sessionStorage = {
      getItem: (k) => (legacyTabMap.has(k) ? legacyTabMap.get(k) : null),
      setItem: (k, v) => legacyTabMap.set(k, String(v)),
      removeItem: (k) => legacyTabMap.delete(k),
      clear: () => legacyTabMap.clear(),
    };
    const legacyMod = await import('./authService.js?legacymig=1');
    let refreshHits = 0;
    mockFetchImpl = async () => {
      refreshHits += 1;
      return jsonResponse(makeSessionPayload('should-not-hit'), 200);
    };
    try {
      await assert.rejects(() => legacyMod.refreshSession(), (err) => err.code === 'stale_refresh_token');
      assert.equal(refreshHits, 0);
    } finally {
      legacyMod.clearAuthSession();
      legacyMod.closeAuthSyncChannel();
      globalThis.sessionStorage = originalSessionStorage;
    }

    // 2. Rotating a brand-new token migrates the legacy string into { fp, exp } AND adds new SHA-256 entry.
    storageMap.set(ROTATED_FINGERPRINTS_STORAGE_KEY, JSON.stringify([legacyFp]));
    clearAuthSession();
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('mignew', 300), 201);
      }
      return jsonResponse({
        installation_id: 'inst-mignew',
        access_token: 'access-mignew-2',
        refresh_token: 'refresh-mignew-2',
        token_type: 'Bearer',
        expires_in: 900,
      });
    };
    await createSession();
    await refreshSession();

    const migrated = JSON.parse(storageMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY));
    const newExpectedFp = await sha256HexForTest('refresh-mignew');
    assert.equal(migrated.length, 2);
    const legacyEntry = migrated.find((e) => e.fp === legacyFp);
    const newEntry = migrated.find((e) => e.fp === newExpectedFp);
    assert.ok(legacyEntry && typeof legacyEntry.exp === 'number' && legacyEntry.exp > Date.now());
    assert.ok(newEntry && /^[0-9a-f]{64}$/.test(newEntry.fp));
  });

  it('prunes expired entries while retaining all unexpired entries', async () => {
    clearAuthSession();
    const expiredFp = await sha256HexForTest('expired-old-token');
    const unexpiredFp = await sha256HexForTest('unexpired-recent-token');
    storageMap.set(
      ROTATED_FINGERPRINTS_STORAGE_KEY,
      JSON.stringify([
        { fp: expiredFp, exp: Date.now() - 10_000 },
        { fp: unexpiredFp, exp: Date.now() + 60_000 },
      ])
    );

    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('prune1', 300), 201);
      }
      return jsonResponse({
        installation_id: 'inst-prune1',
        access_token: 'access-prune1-2',
        refresh_token: 'refresh-prune1-2',
        token_type: 'Bearer',
        expires_in: 900,
      });
    };
    await createSession();
    await refreshSession();

    const entries = JSON.parse(storageMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY));
    const fps = entries.map((e) => e.fp);
    assert.equal(fps.includes(expiredFp), false, 'expired fingerprint must be pruned');
    assert.equal(fps.includes(unexpiredFp), true, 'unexpired fingerprint must be retained');
    assert.equal(fps.includes(await sha256HexForTest('refresh-prune1')), true);
  });

  it('fails closed on corrupted object-format fingerprint entries without wiping storage', async () => {
    const corruptedPayloads = [
      JSON.stringify([{ fp: 123, exp: Date.now() + 10000 }]),
      JSON.stringify([{ fp: 'valid', exp: 'not-a-number' }]),
      JSON.stringify([{ fp: 'valid', exp: -5 }]),
      JSON.stringify([{ fp: '   ', exp: Date.now() + 10000 }]),
      JSON.stringify([{ fp: 'valid', exp: null }]),
      JSON.stringify([null]),
    ];

    for (const bad of corruptedPayloads) {
      clearAuthSession();
      storageMap.set(ROTATED_FINGERPRINTS_STORAGE_KEY, bad);
      let refreshHits = 0;
      mockFetchImpl = async (url) => {
        if (url.endsWith('/api/v1/auth/session')) {
          return jsonResponse(makeSessionPayload('corruptobj', 300), 201);
        }
        refreshHits += 1;
        return jsonResponse(makeSessionPayload('corruptobj-2', 300), 200);
      };
      await createSession();
      await assert.rejects(() => refreshSession(), (err) => err.code === 'refresh_history_corrupted');
      assert.equal(refreshHits, 0);
      assert.equal(storageMap.get(ROTATED_FINGERPRINTS_STORAGE_KEY), bad);
    }
  });

  it('fails closed when Web Crypto SHA-256 is unavailable (never downgrades to weak hash)', async () => {
    clearAuthSession();
    storageMap.delete(ROTATED_FINGERPRINTS_STORAGE_KEY);
    const originalCryptoDesc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: {},
    });

    try {
      let refreshHits = 0;
      mockFetchImpl = async (url) => {
        if (url.endsWith('/api/v1/auth/session')) {
          return jsonResponse(makeSessionPayload('nocrypto', 300), 201);
        }
        refreshHits += 1;
        return jsonResponse(makeSessionPayload('nocrypto-2', 300), 200);
      };
      await createSession();
      await assert.rejects(() => refreshSession(), (err) => err.code === 'refresh_crypto_unavailable');
      assert.equal(refreshHits, 0);
      assert.equal(storageMap.has(ROTATED_FINGERPRINTS_STORAGE_KEY), false);
    } finally {
      if (originalCryptoDesc) {
        Object.defineProperty(globalThis, 'crypto', originalCryptoDesc);
      } else {
        delete globalThis.crypto;
      }
    }
  });
});

describe('session replacement notifications (Medium #3)', () => {
  it('does not notify on first-time createSession and notifies on expired/revoked and stale replacements', async () => {
    clearAuthSession();
    storageMap.delete(ROTATED_FINGERPRINTS_STORAGE_KEY);
    const events = [];
    const unsubscribe = onSessionReplaced((evt) => events.push(evt));

    try {
      // 1. First-time session creation must NOT fire notification.
      mockFetchImpl = async (url) => {
        if (url.endsWith('/api/v1/auth/session')) {
          return jsonResponse(makeSessionPayload('notify-first', 300), 201);
        }
        return jsonResponse({ detail: 'Invalid or expired refresh token.' }, 401);
      };
      await getValidAccessToken();
      assert.equal(events.length, 0);

      // 2. Expiring session failing refresh with 401 triggers replacement notification once.
      clearAuthSession();
      let seq = 0;
      mockFetchImpl = async (url) => {
        if (url.endsWith('/api/v1/auth/session')) {
          seq += 1;
          return jsonResponse(makeSessionPayload(`notify-exp-${seq}`, 10), 201);
        }
        return jsonResponse({ detail: 'Invalid or expired refresh token.' }, 401);
      };
      await createSession();
      await getValidAccessToken();
      assert.equal(events.length, 1);
      assert.deepEqual(events[0], { reason: 'expired_or_revoked' });

      // 3. Second consecutive replacement (no logout) also notifies once.
      await getValidAccessToken();
      assert.equal(events.length, 2);
      assert.deepEqual(events[1], { reason: 'expired_or_revoked' });

      // 4. Stale refresh-token replacement reports reason 'stale_refresh_token'.
      mockFetchImpl = async (url) => {
        if (url.endsWith('/api/v1/auth/session')) {
          seq += 1;
          return jsonResponse(makeSessionPayload(`notify-stale-${seq}`, 10), 201);
        }
        return jsonResponse({ detail: 'Service unavailable' }, 503);
      };
      await createSession();
      await assert.rejects(() => refreshSession(), (err) => err.status === 503);
      await getValidAccessToken();
      assert.equal(events.length, 3);
      assert.deepEqual(events[2], { reason: 'stale_refresh_token' });

      // 5. Unsubscribe stops further notifications.
      unsubscribe();
      mockFetchImpl = async (url) => {
        if (url.endsWith('/api/v1/auth/session')) {
          seq += 1;
          return jsonResponse(makeSessionPayload(`notify-after-unsub-${seq}`, 10), 201);
        }
        return jsonResponse({ detail: 'Invalid' }, 401);
      };
      await createSession();
      await getValidAccessToken();
      assert.equal(events.length, 3);
    } finally {
      unsubscribe();
    }
  });

  it('deduplicates concurrent replacement notifications and ignores throwing listeners', async () => {
    clearAuthSession();
    storageMap.delete(ROTATED_FINGERPRINTS_STORAGE_KEY);
    const events = [];
    const unsubThrow = onSessionReplaced(() => {
      throw new Error('listener boom');
    });
    const unsubRecord = onSessionReplaced((evt) => events.push(evt));

    try {
      let seq = 0;
      mockFetchImpl = async (url) => {
        if (url.endsWith('/api/v1/auth/session')) {
          seq += 1;
          return jsonResponse(makeSessionPayload(`conc-repl-${seq}`, 10), 201);
        }
        await new Promise((r) => setTimeout(r, 15));
        return jsonResponse({ detail: 'Expired' }, 401);
      };

      await createSession();
      const [t1, t2] = await Promise.all([getValidAccessToken(), getValidAccessToken()]);
      assert.equal(t1, t2);
      assert.equal(events.length, 1);
      assert.deepEqual(events[0], { reason: 'expired_or_revoked' });
    } finally {
      unsubThrow();
      unsubRecord();
    }
  });
});
