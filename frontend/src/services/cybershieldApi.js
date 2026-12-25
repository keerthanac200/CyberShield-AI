import { apiRequest, ApiError } from './apiClient.js';
import {
  EMERGENCY_CATEGORIES,
  REQUEST_TIMEOUTS_MS,
  VALIDATION_LIMITS,
} from './apiConstants.js';

const VALID_EMERGENCY_CATEGORY_SET = new Set(
  EMERGENCY_CATEGORIES.map((item) => item.value)
);

/**
 * GET /health
 * Liveness and service capability check.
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
 * Request body: { message: string (trimmed length 1..5000) }
 */
export function analyzeMessage(message, { signal } = {}) {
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

  return apiRequest('/api/v1/analyze/message', {
    method: 'POST',
    body: { message: trimmed },
    timeoutMs: REQUEST_TIMEOUTS_MS.message,
    signal,
  });
}

/**
 * Validate screenshot file locally before upload (mirrors backend constraints).
 */
export function validateScreenshotFile(file) {
  if (!file) {
    return 'Please select a JPG or PNG screenshot to analyze.';
  }

  const lowerName = (file.name || '').toLowerCase();
  const matchedExt = VALIDATION_LIMITS.screenshotAllowedExtensions.find((ext) =>
    lowerName.endsWith(ext)
  );

  if (!matchedExt) {
    return 'Unsupported file type. Please upload a .jpg, .jpeg, or .png image.';
  }

  const expectedMime = matchedExt === '.png' ? 'image/png' : 'image/jpeg';
  const actualMime = typeof file.type === 'string' ? file.type.trim().toLowerCase() : '';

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
 * Request body: multipart/form-data with field `file`.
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
    timeoutMs: REQUEST_TIMEOUTS_MS.screenshot,
    signal,
  });
}

/**
 * GET /api/v1/emergency/{category}
 * Path parameter: category (EmergencyCategory enum value)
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

  return apiRequest(`/api/v1/emergency/${encodeURIComponent(category)}`, {
    method: 'GET',
    timeoutMs: REQUEST_TIMEOUTS_MS.emergency,
    signal,
  });
}

/**
 * POST /api/v1/incident/what-if-clicked
 * Request body: optional fields strictly matching backend/API_CONTRACT.md.
 */
export function submitWhatIfClicked(payload = {}, { signal } = {}) {
  const body = {};

  if (payload.incident_type !== undefined) {
    body.incident_type = payload.incident_type;
  }

  if (payload.details !== undefined) {
    const detailsText = typeof payload.details === 'string' ? payload.details : '';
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
