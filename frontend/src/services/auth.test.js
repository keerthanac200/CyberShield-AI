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
    token_type: 'bearer',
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
      return jsonResponse(makeSessionPayload('1'));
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
        return jsonResponse(makeSessionPayload('1'));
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

  it('sends refresh token and bearer access token on logout and clears session even on 204', async () => {
    mockFetchImpl = async (url, options) => {
      if (url.endsWith('/api/v1/auth/session')) {
        return jsonResponse(makeSessionPayload('1', 300));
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
  it('keeps analysis endpoints anonymous without Authorization or X-Client-Id headers', async () => {
    mockFetchImpl = async () => jsonResponse({ risk_level: 'low' });

    await analyzeMessage('hello world');
    await analyzeUrl('https://example.com');

    assert.equal(fetchCalls.length, 2);
    for (const call of fetchCalls) {
      assert.equal(call.options.headers.Authorization, undefined);
      assert.equal(call.options.headers['X-Client-Id'], undefined);
      assert.notEqual(call.options.credentials, 'include');
    }
    assert.equal(hasActiveSession(), false);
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
