const CLIENT_ID_KEY = 'cybershield_client_id';

let memoryClientId = null;

function generateClientId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const rand = (Math.random() * 16) | 0;
    const value = ch === 'x' ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

export function getClientId() {
  try {
    const existingId = window.localStorage.getItem(CLIENT_ID_KEY);
    if (existingId) {
      memoryClientId = existingId;
      return existingId;
    }
  } catch {
    // localStorage may be unavailable or restricted in private/sandboxed contexts.
  }

  if (memoryClientId) {
    return memoryClientId;
  }

  const newId = generateClientId();
  memoryClientId = newId;

  try {
    window.localStorage.setItem(CLIENT_ID_KEY, newId);
  } catch {
    // Fall back to the stable in-memory ID for the current browser session.
  }

  return newId;
}
