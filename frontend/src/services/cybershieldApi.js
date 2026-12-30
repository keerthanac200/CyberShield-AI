import { apiRequest, ApiError } from './apiClient.js';
import { getClientId } from './clientId.js';

import {
  EMERGENCY_CATEGORIES,
  REQUEST_TIMEOUTS_MS,
  VALIDATION_LIMITS,
} from './apiConstants.js';

const VALID_EMERGENCY_CATEGORY_SET = new Set(
  EMERGENCY_CATEGORIES.map((item) => item.value)
);

const CLIENT_HEADERS = () => ({
  'X-Client-Id': getClientId(),
});

/**
 * GET /health
 */
export function checkHealth({ signal } = {}) {
  return apiRequest('/health', {
    method: 'GET',
    timeoutMs: REQUEST_TIMEOUTS_MS.health,
    signal,
  });
}

/**
 * POST /api/v1/analyze/message
 * Supports optional language_hint.
 */
export function analyzeMessage(
  message,
  { signal, languageHint } = {}
) {
  const trimmed = typeof message === 'string' ? message.trim() : '';

  if (trimmed.length < VALIDATION_LIMITS.messageMinLength) {
    return Promise.reject(
      new ApiError('Please enter a message to analyze.', {
        status: 422,
        code: 'validation',
      })
    );
  }

  if (trimmed.length > VALIDATION_LIMITS.messageMaxLength) {
    return Promise.reject(
      new ApiError(
        `Message cannot exceed ${VALIDATION_LIMITS.messageMaxLength.toLocaleString()} characters.`,
        { status: 422, code: 'validation' }
      )
    );
  }

  const body = { message: trimmed };

  if (languageHint) {
    body.language_hint = languageHint;
  }

  return apiRequest('/api/v1/analyze/message', {
    method: 'POST',
    body,
    headers: CLIENT_HEADERS(),
    timeoutMs: REQUEST_TIMEOUTS_MS.message,
    signal,
  });
}

/**
 * Validate screenshot file locally.
 */
export function validateScreenshotFile(file) {
  if (!file) {
    return 'Please select a JPG or PNG screenshot to analyze.';
  }

  const lowerName = (file.name || '').toLowerCase();

  const matchedExt = VALIDATION_LIMITS.screenshotAllowedExtensions.find(
    (ext) => lowerName.endsWith(ext)
  );

  if (!matchedExt) {
    return 'Unsupported file type. Please upload a .jpg, .jpeg, or .png image.';
  }

  const expectedMime = matchedExt === '.png' ? 'image/png' : 'image/jpeg';

  const actualMime =
    typeof file.type === 'string' ? file.type.trim().toLowerCase() : '';

  if (actualMime && actualMime !== expectedMime) {
    return `File type mismatch: a ${matchedExt} file must have MIME type ${expectedMime}.`;
  }

  if (file.size <= 0) {
    return 'The selected file is empty.';
  }

  if (file.size > VALIDATION_LIMITS.screenshotMaxSizeBytes) {
    return 'File exceeds the 5 MB upload limit. Please upload a smaller screenshot.';
  }

  return null;
}

/**
 * POST /api/v1/analyze/screenshot
 */
export function analyzeScreenshot(file, { signal } = {}) {
  const validationError = validateScreenshotFile(file);

  if (validationError) {
    return Promise.reject(
      new ApiError(validationError, {
        status: 422,
        code: 'validation',
      })
    );
  }

  const formData = new FormData();
  formData.append('file', file);

  return apiRequest('/api/v1/analyze/screenshot', {
    method: 'POST',
    body: formData,
    headers: CLIENT_HEADERS(),
    timeoutMs: REQUEST_TIMEOUTS_MS.screenshot,
    signal,
  });
}

/**
 * POST /api/v1/analyze/url
 */
export function analyzeUrl(
  url,
  { includeAi = false, signal } = {}
) {
  const trimmed = typeof url === 'string' ? url.trim() : '';

  if (!trimmed || trimmed.length > 2048) {
    return Promise.reject(
      new ApiError('Please enter a valid URL (maximum 2048 characters).', {
        status: 422,
        code: 'validation',
      })
    );
  }

  try {
    const parsed = new URL(trimmed);

    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('Invalid protocol');
    }
  } catch {
    return Promise.reject(
      new ApiError('Please enter a valid HTTP or HTTPS URL.', {
        status: 422,
        code: 'validation',
      })
    );
  }

  return apiRequest('/api/v1/analyze/url', {
    method: 'POST',
    body: {
      url: trimmed,
      include_ai: Boolean(includeAi),
    },
    headers: CLIENT_HEADERS(),
    timeoutMs: REQUEST_TIMEOUTS_MS.url,
    signal,
  });
}

/**
 * GET /api/v1/reports
 */
export function getReports({
  analysisType,
  riskLevel,
  page = 1,
  pageSize = 20,
  signal,
} = {}) {
  const params = new URLSearchParams();

  if (analysisType) params.set('analysis_type', analysisType);
  if (riskLevel) params.set('risk_level', riskLevel);

  params.set('page', String(page));
  params.set('page_size', String(pageSize));

  return apiRequest(`/api/v1/reports?${params.toString()}`, {
    method: 'GET',
    headers: CLIENT_HEADERS(),
    timeoutMs: REQUEST_TIMEOUTS_MS.reports,
    signal,
  });
}

/**
 * GET /api/v1/reports/summary
 */
export function getReportSummary({ analysisType, signal } = {}) {
  const params = new URLSearchParams();

  if (analysisType) params.set('analysis_type', analysisType);

  const query = params.toString();

  return apiRequest(
    `/api/v1/reports/summary${query ? `?${query}` : ''}`,
    {
      method: 'GET',
      headers: CLIENT_HEADERS(),
      timeoutMs: REQUEST_TIMEOUTS_MS.reports,
      signal,
    }
  );
}

/**
 * GET /api/v1/reports/{report_id}
 */
export function getReportDetail(reportId, { signal } = {}) {
  if (!reportId) {
    return Promise.reject(
      new ApiError('A valid report ID is required.', {
        status: 422,
        code: 'validation',
      })
    );
  }

  return apiRequest(
    `/api/v1/reports/${encodeURIComponent(reportId)}`,
    {
      method: 'GET',
      headers: CLIENT_HEADERS(),
      timeoutMs: REQUEST_TIMEOUTS_MS.reportDetail,
      signal,
    }
  );
}

/**
 * DELETE /api/v1/reports/{report_id}
 */
export function deleteReport(reportId, { signal } = {}) {
  if (!reportId) {
    return Promise.reject(
      new ApiError('A valid report ID is required.', {
        status: 422,
        code: 'validation',
      })
    );
  }

  return apiRequest(
    `/api/v1/reports/${encodeURIComponent(reportId)}`,
    {
      method: 'DELETE',
      headers: CLIENT_HEADERS(),
      timeoutMs: REQUEST_TIMEOUTS_MS.reports,
      signal,
    }
  );
}

/**
 * DELETE /api/v1/reports
 * Delete all saved reports for the current browser.
 */
export function deleteAllReports({ signal } = {}) {
  return apiRequest('/api/v1/reports', {
    method: 'DELETE',
    headers: CLIENT_HEADERS(),
    timeoutMs: REQUEST_TIMEOUTS_MS.reports,
    signal,
  });
}

/**
 * POST /api/v1/chat
 */
export function sendChatMessage({
  message,
  history = [],
  languageHint,
  signal,
} = {}) {
  const trimmed = typeof message === 'string' ? message.trim() : '';

  if (!trimmed || trimmed.length > 1500) {
    return Promise.reject(
      new ApiError('Message must contain between 1 and 1500 characters.', {
        status: 422,
        code: 'validation',
      })
    );
  }

  if (!Array.isArray(history) || history.length > 10) {
    return Promise.reject(
      new ApiError('Chat history cannot contain more than 10 messages.', {
        status: 422,
        code: 'validation',
      })
    );
  }

  const body = {
    message: trimmed,
    history,
  };

  if (languageHint) {
    body.language_hint = languageHint;
  }

  return apiRequest('/api/v1/chat', {
    method: 'POST',
    body,
    timeoutMs: REQUEST_TIMEOUTS_MS.chat,
    signal,
  });
}

/**
 * GET /api/v1/emergency/{category}
 */
export function getEmergencyGuidance(category, { signal } = {}) {
  if (!VALID_EMERGENCY_CATEGORY_SET.has(category)) {
    return Promise.reject(
      new ApiError('Please select a valid emergency category.', {
        status: 422,
        code: 'validation',
      })
    );
  }

  return apiRequest(
    `/api/v1/emergency/${encodeURIComponent(category)}`,
    {
      method: 'GET',
      timeoutMs: REQUEST_TIMEOUTS_MS.emergency,
      signal,
    }
  );
}

/**
 * POST /api/v1/incident/what-if-clicked
 */
export function submitWhatIfClicked(payload = {}, { signal } = {}) {
  const body = {};

  if (payload.incident_type !== undefined) {
    body.incident_type = payload.incident_type;
  }

  if (payload.details !== undefined) {
    const detailsText =
      typeof payload.details === 'string' ? payload.details : '';

    if (detailsText.length > VALIDATION_LIMITS.incidentDetailsMaxLength) {
      return Promise.reject(
        new ApiError(
          `Details cannot exceed ${VALIDATION_LIMITS.incidentDetailsMaxLength.toLocaleString()} characters.`,
          { status: 422, code: 'validation' }
        )
      );
    }

    body.details = detailsText.trim() ? detailsText : null;
  }

  const booleanFields = [
    'money_lost',
    'entered_credentials',
    'entered_sensitive_info',
    'downloaded_or_installed_app',
    'granted_remote_access',
  ];

  for (const field of booleanFields) {
    if (payload[field] !== undefined) {
      body[field] = Boolean(payload[field]);
    }
  }

  return apiRequest('/api/v1/incident/what-if-clicked', {
    method: 'POST',
    body,
    timeoutMs: REQUEST_TIMEOUTS_MS.incident,
    signal,
  });
}