// Settings + attempts persistence (spec §7 storage schema). No DOM: the storage object is
// injectable (anything with getItem/setItem, e.g. localStorage or an in-memory stub).
// Corrupt or unreadable data never crashes the app: it is ignored and defaults are used.

import { normalizeSettings } from "../drill/session.js";

export const SETTINGS_KEY = "bld.settings.v1";
export const ATTEMPTS_KEY = "bld.attempts.v1";
export const INTRO_KEY = "bld.intro.v1";
export const OWNER_KEY = "bld.syncOwner.v1";
export const SETTINGS_AT_KEY = "bld.settingsAt.v1";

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

// Optional fields added after v1 shipped; older attempts simply lack them.
//   itemViewMs: number[]  ms spent on each memo item (in memo order) in one-at-a-time memo
const validViewMs = (v) => Array.isArray(v) && v.every((x) => Number.isFinite(x) && x >= 0);

/** Drop malformed optional fields instead of rejecting the whole attempt. */
function cleanAttempt(a) {
  if ("itemViewMs" in a && !validViewMs(a.itemViewMs)) {
    const { itemViewMs, ...rest } = a;
    return rest;
  }
  return a;
}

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
      attemptsCache = Array.isArray(raw) ? raw.filter(isAttempt).map(cleanAttempt) : [];
    }
    return attemptsCache;
  };

  return {
    /** Whether the one-time "before you start" popup was dismissed. */
    introSeen: () => readJSON(INTRO_KEY) === true,
    markIntroSeen: () => writeJSON(INTRO_KEY, true),

    loadSettings: () => normalizeSettings(readJSON(SETTINGS_KEY)),
    /** `at`: when the change was made (ISO), so sync can tell which copy is newer. */
    saveSettings: (s, at = new Date().toISOString()) =>
      writeJSON(SETTINGS_KEY, normalizeSettings(s)) && writeJSON(SETTINGS_AT_KEY, at),
    /** When settings were last changed on this device (ISO), or null if never. */
    settingsUpdatedAt: () => { const v = readJSON(SETTINGS_AT_KEY); return typeof v === "string" ? v : null; },

    /** All stored attempts, oldest first (a copy). */
    loadAttempts: () => attempts().slice(),

    addAttempt(a) {
      if (!isAttempt(a)) throw new Error("invalid attempt");
      attempts().push(cleanAttempt(a));
      return writeJSON(ATTEMPTS_KEY, attempts());
    },

    /** Merge fields into a stored attempt (e.g. a scramble that arrived after Check). */
    updateAttempt(id, fields) {
      const a = attempts().find((x) => x.id === id);
      if (!a) return false;
      Object.assign(a, fields);
      return writeJSON(ATTEMPTS_KEY, attempts());
    },

    /** Add attempts from elsewhere (the server) that aren't stored yet; keeps oldest-first order.
     *  Malformed ones are skipped. Returns how many were added. */
    mergeAttempts(list) {
      const have = new Set(attempts().map((a) => a.id));
      const fresh = (Array.isArray(list) ? list : []).filter((a) => isAttempt(a) && !have.has(a.id)).map(cleanAttempt);
      if (!fresh.length) return 0;
      attemptsCache = [...attempts(), ...fresh].sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));
      writeJSON(ATTEMPTS_KEY, attemptsCache);
      return fresh.length;
    },

    /** Replace every stored attempt (a different account signed in on this device). */
    replaceAttempts(list) {
      attemptsCache = [];
      writeJSON(ATTEMPTS_KEY, attemptsCache);
      return this.mergeAttempts(list);
    },

    /** Id of the account this device's history belongs to (null = never signed in). */
    syncOwner: () => { const v = readJSON(OWNER_KEY); return typeof v === "string" ? v : null; },
    setSyncOwner: (id) => writeJSON(OWNER_KEY, id),
  };
}
