export function loadObject(key, fallback) {
  try {
    const stored = localStorage.getItem(key);
    return stored === null ? fallback : JSON.parse(stored);
  } catch {
    return fallback;
  }
}

export function saveObject(key, value, onFailure = () => {}) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    onFailure();
    return false;
  }
}

export function makeId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
