// Settings + attempts persistence (spec §7 storage schema). No DOM: the storage object is
// injectable (anything with getItem/setItem, e.g. localStorage or an in-memory stub).
// Corrupt or unreadable data never crashes the app: it is ignored and defaults are used.

import { normalizeSettings } from "../drill/session.js";

export const SETTINGS_KEY = "bld.settings.v1";
export const ATTEMPTS_KEY = "bld.attempts.v1";

/** Minimal in-memory Storage (fallback when localStorage is unavailable, and for tests). */
export function memoryStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    get size() { return m.size; },
  };
}

/** localStorage if usable, else an in-memory fallback (e.g. storage blocked). */
export function defaultStorage() {
  try {
    const ls = globalThis.localStorage;
    const probe = "bld.__probe__";
    ls.setItem(probe, "1");
    ls.removeItem(probe);
    return ls;
  } catch {
    return memoryStorage();
  }
}

const isAttempt = (a) =>
  a && typeof a === "object" && typeof a.id === "string" && typeof a.ts === "string" &&
  a.memo && typeof a.memo === "object" && a.recall && typeof a.recall === "object" &&
  Number.isFinite(a.correct) && Number.isFinite(a.total);

export function createStore(storage = defaultStorage()) {
  const readJSON = (key) => {
    try {
      const raw = storage.getItem(key);
      return raw == null ? null : JSON.parse(raw);
    } catch {
      return null;
    }
  };
  const writeJSON = (key, value) => {
    try {
      storage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false; // quota exceeded / storage blocked: keep running
    }
  };

  let attemptsCache = null;
  const attempts = () => {
    if (!attemptsCache) {
      const raw = readJSON(ATTEMPTS_KEY);
      attemptsCache = Array.isArray(raw) ? raw.filter(isAttempt) : [];
    }
    return attemptsCache;
  };

  return {
    loadSettings: () => normalizeSettings(readJSON(SETTINGS_KEY)),
    saveSettings: (s) => writeJSON(SETTINGS_KEY, normalizeSettings(s)),

    /** All stored attempts, oldest first (a copy). */
    loadAttempts: () => attempts().slice(),

    addAttempt(a) {
      if (!isAttempt(a)) throw new Error("invalid attempt");
      attempts().push(a);
      return writeJSON(ATTEMPTS_KEY, attempts());
    },

    /** Merge fields into a stored attempt (e.g. a scramble that arrived after Check). */
    updateAttempt(id, fields) {
      const a = attempts().find((x) => x.id === id);
      if (!a) return false;
      Object.assign(a, fields);
      return writeJSON(ATTEMPTS_KEY, attempts());
    },
  };
}
