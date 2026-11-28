// Drill state machine (spec §6): home -> memo -> [delay] -> recall -> result -> memo ...
// Pure logic, no DOM, no timers: time comes from an injectable clock, and the UI calls
// tick() to let the session react to the memo time limit / recall delay expiring.

import { generateState } from "../cube/generate.js";
import { toFacelets } from "../cube/state.js";
import { trace } from "../cube/trace.js";
import { LETTERS } from "../cube/scheme.js";
import { scoreAttempt } from "./score.js";

export const DEFAULT_SETTINGS = Object.freeze({
  quiz: "both",          // "both" | "edges" | "corners"
  scope: "full",         // "full" | "U" | "E" | "D"
  presentation: "stickers", // "stickers" | "letters"
  pairs: true,
  showScramble: false,
  timeLimitS: 0,         // 0 = off
  recallDelayS: 0,       // 0 = off
});

export const SETTING_OPTIONS = Object.freeze({
  quiz: ["both", "edges", "corners"],
  scope: ["full", "U", "E", "D"],
  presentation: ["stickers", "letters"],
  pairs: [true, false],
  showScramble: [true, false],
  timeLimitS: [0, 30, 60, 90, 120],
  recallDelayS: [0, 15, 30, 60],
});

/** Copy of `s` with every unknown / invalid field replaced by its default. */
export function normalizeSettings(s) {
  const out = { ...DEFAULT_SETTINGS };
  if (s && typeof s === "object") {
    for (const k of Object.keys(DEFAULT_SETTINGS)) {
      if (SETTING_OPTIONS[k].includes(s[k])) out[k] = s[k];
    }
  }
  return out;
}

/** Quiz actually used: the E slice has no corners, so it forces edges. */
export const effectiveQuiz = (settings) => (settings.scope === "E" ? "edges" : settings.quiz);

/** Section keys quizzed, in display order. */
export const quizSections = (settings) => {
  const q = effectiveQuiz(settings);
  return q === "both" ? ["edges", "corners"] : [q];
};

/**
 * Generate one drill: a random state for the scope, traced; regenerated silently while
 * every quizzed section would be empty.
 * @returns {{state, memo:Record<string,string[]>, parity:boolean, sections:string[]}}
 */
export function generateDrill(settings, rng = Math.random, maxTries = 1000) {
  const sections = quizSections(settings);
  for (let t = 0; t < maxTries; t++) {
    const state = generateState(settings.scope, rng);
    const traced = trace(toFacelets(state));
    const memo = {};
    for (const k of sections) memo[k] = traced[k];
    if (sections.some((k) => memo[k].length > 0)) {
      return { state, memo, parity: traced.parity, sections };
    }
  }
  throw new Error("could not generate a non-empty memo");
}

const MAX_EXTRA = 6; // extra letters allowed beyond the expected length in a section

/**
 * @param {object} opts
 * @param {object} [opts.settings]
 * @param {() => number} [opts.rng]
 * @param {() => number} [opts.clock]  milliseconds, e.g. performance.now / Date.now
 * @param {() => string} [opts.timestamp] ISO timestamp for attempts
 * @param {(drill) => void} [opts.onDrillGenerated] called for every drill generated (prefetch hook)
 */
export function createSession({
  settings = DEFAULT_SETTINGS,
  rng = Math.random,
  clock = () => Date.now(),
  timestamp = () => new Date().toISOString(),
  newId = () => Date.now().toString(36) + Math.floor(rng() * 1e9).toString(36),
  onDrillGenerated = () => {},
} = {}) {
  let cfg = normalizeSettings(settings);
  let upcoming = null;

  const s = {
    phase: "home",
    drill: null,       // current drill (+ scramble fields set by the UI layer)
    memoStart: 0, memoMs: 0,
    delayEnd: 0,
    recallStart: 0, recallMs: 0,
    recall: {},        // section -> string[]
    active: null,      // active recall section
    result: null,      // { score, attempt }
  };

  function makeUpcoming() {
    upcoming = generateDrill(cfg, rng);
    upcoming.scramble = null;
    upcoming.scrambleStatus = "pending"; // "pending" | "ready" | "unavailable"
    onDrillGenerated(upcoming);
    return upcoming;
  }

  function startMemo() {
    if (!upcoming) makeUpcoming();
    s.drill = upcoming;
    upcoming = null;
    s.phase = "memo";
    s.memoStart = clock();
    s.memoMs = 0; s.recallMs = 0;
    s.recall = Object.fromEntries(s.drill.sections.map((k) => [k, []]));
    s.active = firstSection();
    s.result = null;
    makeUpcoming(); // next drill's scramble starts computing now
  }

  // First quizzed section with letters (an empty section can't be typed into).
  const nonEmpty = () => s.drill.sections.filter((k) => s.drill.memo[k].length > 0);
  const firstSection = () => nonEmpty()[0] ?? s.drill.sections[0];

  function enterRecall(now) {
    s.phase = "recall";
    s.recallStart = now;
  }

  function endMemo(now = clock()) {
    if (s.phase !== "memo") return;
    const limit = cfg.timeLimitS * 1000;
    s.memoMs = Math.max(0, now - s.memoStart);
    if (limit && s.memoMs > limit) s.memoMs = limit;
    if (cfg.recallDelayS > 0) {
      s.phase = "delay";
      s.delayEnd = now + cfg.recallDelayS * 1000;
    } else {
      enterRecall(now);
    }
  }

  const api = {
    get phase() { return s.phase; },
    get state() { return s; },
    get settings() { return cfg; },
    get upcoming() { return upcoming; },

    /** Change settings (only meaningful on home/result). Regenerates the upcoming drill. */
    setSettings(next) {
      const prev = cfg;
      cfg = normalizeSettings({ ...cfg, ...next });
      const affectsDrill = prev.scope !== cfg.scope || effectiveQuiz(prev) !== effectiveQuiz(cfg);
      if (affectsDrill && upcoming) makeUpcoming();
      return cfg;
    },

    /** Pre-generate the first drill (so its scramble can be prefetched before Start). */
    prepare() { if (!upcoming) makeUpcoming(); return upcoming; },

    start() {
      if (s.phase !== "home" && s.phase !== "result") return;
      startMemo();
    },
    next() { api.start(); },

    endMemo,

    /** Memo time shown: counts up, or down (remaining) when a limit is set. */
    memoClock(now = clock()) {
      const elapsed = Math.max(0, now - s.memoStart);
      const limit = cfg.timeLimitS * 1000;
      return limit ? { mode: "down", ms: Math.max(0, limit - elapsed) } : { mode: "up", ms: elapsed };
    },
    delayRemaining(now = clock()) { return Math.max(0, s.delayEnd - now); },
    recallElapsed(now = clock()) { return Math.max(0, now - s.recallStart); },

    /** Advance time-driven transitions. Returns true if the phase changed. */
    tick(now = clock()) {
      const before = s.phase;
      if (s.phase === "memo" && cfg.timeLimitS && now - s.memoStart >= cfg.timeLimitS * 1000) {
        endMemo(s.memoStart + cfg.timeLimitS * 1000);
        if (s.phase === "delay" && now >= s.delayEnd) enterRecall(s.delayEnd);
      } else if (s.phase === "delay" && now >= s.delayEnd) {
        enterRecall(s.delayEnd);
      }
      return s.phase !== before;
    },

    skipDelay(now = clock()) { if (s.phase === "delay") enterRecall(now); },

    /** Type one letter A–X into the active section (auto-advancing when it is full). */
    type(letter) {
      if (s.phase !== "recall") return false;
      letter = String(letter).toUpperCase();
      if (letter.length !== 1 || !LETTERS.includes(letter)) return false;
      const order = s.drill.sections;
      let k = s.active;
      const expected = (key) => s.drill.memo[key].length;
      if (s.recall[k].length >= expected(k)) {
        // Full: move on to the next section, if any.
        const later = order.slice(order.indexOf(k) + 1).find((key) => s.recall[key].length < expected(key));
        if (later) k = later;
      }
      if (s.recall[k].length >= expected(k) + MAX_EXTRA) return false;
      s.active = k;
      s.recall[k].push(letter);
      if (s.recall[k].length === expected(k)) {
        const i = order.indexOf(k);
        const nxt = order.slice(i + 1).find((key) => expected(key) > 0);
        if (nxt) s.active = nxt;
      }
      return true;
    },

    /** Delete the last letter; crosses back into the previous section if the active one is empty. */
    backspace() {
      if (s.phase !== "recall") return false;
      const order = s.drill.sections;
      let i = order.indexOf(s.active);
      while (i > 0 && s.recall[order[i]].length === 0) i--;
      const k = order[i];
      s.active = k;
      return s.recall[k].pop() !== undefined;
    },

    /** Move recall focus to a section (tap on it). */
    focus(section) {
      if (s.phase === "recall" && s.drill.sections.includes(section)) s.active = section;
    },

    /** Submit recall (allowed with fewer letters than expected) and build the attempt record. */
    check(now = clock()) {
      if (s.phase !== "recall") return null;
      s.recallMs = Math.max(0, now - s.recallStart);
      const memo = {}, recall = {};
      for (const k of s.drill.sections) {
        memo[k] = s.drill.memo[k].join("");
        recall[k] = s.recall[k].join("");
      }
      const score = scoreAttempt(memo, recall);
      const attempt = {
        id: newId(),
        ts: timestamp(),
        settings: { quiz: effectiveQuiz(cfg), scope: cfg.scope, presentation: cfg.presentation },
        scramble: s.drill.scrambleStatus === "ready" ? s.drill.scramble : null,
        memo, recall,
        memoMs: Math.round(s.memoMs),
        recallMs: Math.round(s.recallMs),
        correct: score.correct,
        total: score.total,
        success: score.success,
      };
      s.result = { score, attempt };
      s.phase = "result";
      return attempt;
    },

    /** Abandon the current drill and go home. */
    home() {
      s.phase = "home";
      s.drill = null;
      s.result = null;
    },
  };
  return api;
}
