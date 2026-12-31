import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

// Mock minimal localStorage before importing authService so legacy cleanup can be verified.
const storageMap = new Map([
  ['cybershield_client_id', 'legacy-client-id'],
  ['unrelated_setting', 'keep-me'],
]);

globalThis.localStorage = {
  getItem: (key) => storageMap.get(key) ?? null,
  setItem: (key, value) => storageMap.set(key, String(value)),
  removeItem: (key) => storageMap.delete(key),
  clear: () => storageMap.clear(),
};

const {
  clearAuthSession,
  createSession,
  getInstallationId,
  getValidAccessToken,
  hasActiveSession,
  logout,
  refreshSession,
} = await import('./authService.js');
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
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('1', 300));
      }
      return jsonResponse({ detail: 'Service unavailable' }, 503);
    };

    await createSession();
    await assert.rejects(() => refreshSession(), (err) => err.status === 503);
    assert.equal(hasActiveSession(), true);
    assert.equal(await getValidAccessToken(), 'access-1');

    mockFetchImpl = async () => {
      throw new TypeError('Failed to fetch');
    };
    await assert.rejects(() => refreshSession());
    assert.equal(hasActiveSession(), true);

    mockFetchImpl = async () => {
      const abortErr = new Error('aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    };
    await assert.rejects(() => refreshSession(), (err) => err.code === 'timeout');
    assert.equal(hasActiveSession(), true);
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
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('1', 300), 201);
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        return new Promise((resolve) => {
          resolveRefresh = resolve;
        });
      }
      if (url.endsWith('/api/v1/auth/logout')) {
        return jsonResponse({ success: true }, 200);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    const pendingRefresh = refreshSession();
    await logout();
    resolveRefresh(jsonResponse(makeSessionPayload('stale-refresh', 300)));

    await assert.rejects(() => pendingRefresh, (err) => err.code === 'aborted');
    assert.equal(hasActiveSession(), false);
    assert.equal(getInstallationId(), null);
  });

  it('does not let a stale refresh 401 clear a new session created after logout', async () => {
    let resolveRefresh;
    let sessionCount = 0;
    mockFetchImpl = async (url) => {
      if (url.endsWith('/api/v1/auth/session')) {
        sessionCount += 1;
        return jsonResponse(makeSessionPayload(`new-${sessionCount}`, 300), 201);
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        return new Promise((resolve) => {
          resolveRefresh = resolve;
        });
      }
      if (url.endsWith('/api/v1/auth/logout')) {
        return jsonResponse({ success: true }, 200);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await createSession();
    const staleRefresh = refreshSession();
    await logout();
    const newToken = await createSession();
    assert.equal(newToken, 'access-new-2');

    resolveRefresh(jsonResponse({ detail: 'Invalid refresh token' }, 401));
    await assert.rejects(() => staleRefresh, (err) => err.status === 401);

    assert.equal(hasActiveSession(), true);
    assert.equal(getInstallationId(), 'inst-new-2');
  });
});
