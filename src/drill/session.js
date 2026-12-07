// Drill state machine (spec §6): home -> memo -> [delay] -> recall -> result -> memo ...
// Pure logic, no DOM, no timers: time comes from an injectable clock, and the UI calls
// tick() to let the session react to the recall delay expiring.

import { generateState } from "../cube/generate.js";
import { toFacelets } from "../cube/state.js";
import { trace } from "../cube/trace.js";
import { LETTERS } from "../cube/scheme.js";
import { scoreAttempt } from "./score.js";
import { simulate } from "../cube/simulate.js";

export const DEFAULT_SETTINGS = Object.freeze({
  mode: "memo",          // "memo" (memorise the app's trace) | "trace" (trace the cube yourself; any valid answer)
  quiz: "both",          // "both" | "edges" | "corners"
  memoOrder: "edges",    // with quiz "both": which section is memorised first, "edges" | "corners"
  recallOrder: "corners", // with quiz "both": which section is typed (and reported) first
  scope: "full",         // "full" | "U" | "E" | "D"
  colours: true,         // memo items drawn as colour tokens (primary + secondary colours)
  letters: false,        // memo items show their letter (at least one of colours/letters is on)
  pairs: true,
  oneAtATime: false,     // memo shows one item at a time, navigated back and forth
  showScramble: false,
  recallDelayS: 0,       // 0 = off
  edgeBuffer: "B",       // buffer piece UR; the sticker traced from: B (top) or M (right)
  cornerBuffer: "E",     // buffer piece UBL; the sticker traced from: A (top), E (left) or R (back)
});

export const SETTING_OPTIONS = Object.freeze({
  mode: ["memo", "trace"],
  quiz: ["both", "edges", "corners"],
  memoOrder: ["edges", "corners"],
  recallOrder: ["corners", "edges"],
  scope: ["full", "U", "E", "D"],
  colours: [true, false],
  letters: [true, false],
  pairs: [true, false],
  oneAtATime: [true, false],
  showScramble: [true, false],
  recallDelayS: [0, 15, 30, 60],
  edgeBuffer: ["B", "M"],
  cornerBuffer: ["A", "E", "R"],
});

// Pre-2026-11-28 settings had presentation: "stickers" | "letters" instead of two toggles.
const LEGACY_PRESENTATION = {
  stickers: { colours: true, letters: true },
  letters: { colours: false, letters: true },
};

/**
 * Copy of `s` with every unknown / invalid field replaced by its default. Migrates the old
 * `presentation` setting and drops removed ones (e.g. timeLimitS). Colours and letters can't
 * both be off: if they are, colours is switched back on.
 */
export function normalizeSettings(s) {
  const out = { ...DEFAULT_SETTINGS };
  if (s && typeof s === "object") {
    const legacy = LEGACY_PRESENTATION[s.presentation];
    if (legacy && typeof s.colours !== "boolean" && typeof s.letters !== "boolean") Object.assign(out, legacy);
    for (const k of Object.keys(DEFAULT_SETTINGS)) {
      if (SETTING_OPTIONS[k].includes(s[k])) out[k] = s[k];
    }
  }
  if (!out.colours && !out.letters) out.colours = true;
  return out;
}

/** The memo as one sequence, in memo order (drill.sections): [{ section, letter, i (index within section) }]. */
export const memoItems = (drill) =>
  drill.sections.flatMap((section) => drill.memo[section].map((letter, i) => ({ section, letter, i })));

/** Quiz actually used: the E slice has no corners, so it forces edges. */
export const effectiveQuiz = (settings) => (settings.scope === "E" ? "edges" : settings.quiz);

const ordered = (settings, first) => {
  const q = effectiveQuiz(settings);
  if (q !== "both") return [q];
  return first === "corners" ? ["corners", "edges"] : ["edges", "corners"];
};

/** Section keys quizzed, in memo order (default edges first). */
export const quizSections = (settings) => ordered(settings, settings.memoOrder ?? DEFAULT_SETTINGS.memoOrder);

/** Section keys quizzed, in recall order (default corners first). */
export const recallSections = (settings) => ordered(settings, settings.recallOrder ?? DEFAULT_SETTINGS.recallOrder);

/** The buffer stickers to trace from: { edgeBuffer, cornerBuffer }. */
export const buffersOf = (settings) => ({ edgeBuffer: settings.edgeBuffer, cornerBuffer: settings.cornerBuffer });

/**
 * Generate one drill: a random state for the scope, traced; regenerated silently while
 * every quizzed section would be empty.
 * @returns {{state, memo:Record<string,string[]>, parity:boolean, sections:string[], recallSections:string[], buffers}}
 *   sections = memo order, recallSections = the same sections in recall order
 */
export function generateDrill(settings, rng = Math.random, maxTries = 1000) {
  const sections = quizSections(settings);
  const buffers = buffersOf({ ...DEFAULT_SETTINGS, ...settings });
  for (let t = 0; t < maxTries; t++) {
    const state = generateState(settings.scope, rng);
    const traced = trace(toFacelets(state), buffers);
    const memo = {};
    for (const k of sections) memo[k] = traced[k];
    if (sections.some((k) => memo[k].length > 0)) {
      return { state, memo, parity: traced.parity, sections, recallSections: recallSections(settings), buffers };
    }
  }
  throw new Error("could not generate a non-empty memo");
}

// Fixed cap per section, independent of the memo length so the cap never reveals how many
// letters were expected (a full-cube edge memo is rarely above ~18).
const MAX_LETTERS = 30;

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
    // one-at-a-time memo: index of the item shown (into memoItems), ms spent on each item
    memoIndex: 0, itemViewMs: null, viewSince: 0,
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
    s.drill.mode = cfg.mode;
    upcoming = null;
    s.phase = "memo";
    s.memoStart = clock();
    s.memoMs = 0; s.recallMs = 0;
    s.recall = Object.fromEntries(s.drill.recallSections.map((k) => [k, []]));
    s.active = firstSection();
    s.result = null;
    s.memoIndex = 0;
    s.itemViewMs = cfg.oneAtATime && cfg.mode === "memo" ? memoItems(s.drill).map(() => 0) : null;
    s.viewSince = s.memoStart;
    makeUpcoming(); // next drill's scramble starts computing now
  }

  // First quizzed section with letters (an empty section can't be typed into).
  const nonEmpty = () => s.drill.recallSections.filter((k) => s.drill.memo[k].length > 0);
  const firstSection = () => nonEmpty()[0] ?? s.drill.recallSections[0];

  function enterRecall(now) {
    s.phase = "recall";
    s.recallStart = now;
  }

  // Credit the time since the last navigation to the item currently shown.
  function creditView(now) {
    if (!s.itemViewMs || !s.itemViewMs.length) return;
    s.itemViewMs[s.memoIndex] += Math.max(0, now - s.viewSince);
    s.viewSince = now;
  }

  function endMemo(now = clock()) {
    if (s.phase !== "memo") return;
    s.memoMs = Math.max(0, now - s.memoStart);
    creditView(now);
    if (cfg.recallDelayS > 0) {
      s.phase = "delay";
      s.delayEnd = now + cfg.recallDelayS * 1000;
    } else {
      enterRecall(now);
    }
  }

  // Trace mode: the user's letters are executed on the cube; any answer that solves it passes.
  function checkTrace(memo, recall) {
    const typed = Object.fromEntries(s.drill.recallSections.map((k) => [k, s.recall[k].slice()]));
    const sim = simulate(toFacelets(s.drill.state), typed, s.drill.buffers);
    const valid = s.drill.sections.filter((k) => sim.sections[k].solved).length;
    const attempt = {
      id: newId(),
      ts: timestamp(),
      mode: "trace",
      settings: { quiz: effectiveQuiz(cfg), scope: cfg.scope, mode: "trace", memoOrder: cfg.memoOrder, recallOrder: cfg.recallOrder, ...s.drill.buffers },
      scramble: s.drill.scrambleStatus === "ready" ? s.drill.scramble : null,
      memo, recall,                       // memo = the app's own trace, for reference
      memoMs: Math.round(s.memoMs),       // time spent tracing
      recallMs: Math.round(s.recallMs),
      correct: valid,                     // sections that solve
      total: s.drill.sections.length,
      success: sim.solved,
    };
    s.result = { sim, attempt };
    s.phase = "result";
    return attempt;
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
      const affectsDrill = prev.scope !== cfg.scope || effectiveQuiz(prev) !== effectiveQuiz(cfg)
        || prev.memoOrder !== cfg.memoOrder || prev.recallOrder !== cfg.recallOrder || prev.edgeBuffer !== cfg.edgeBuffer || prev.cornerBuffer !== cfg.cornerBuffer;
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

    /** Memo time so far (the memo timer only counts up). */
    memoElapsed(now = clock()) { return Math.max(0, now - s.memoStart); },

    /**
     * One-at-a-time memo: show item `index` (clamped to the sequence). Time spent on the
     * previous item is recorded when one-at-a-time was on at memo start. Returns the index shown.
     */
    viewItem(index, now = clock()) {
      if (s.phase !== "memo") return s.memoIndex;
      const n = memoItems(s.drill).length;
      const i = Math.max(0, Math.min(n - 1, Math.trunc(index) || 0));
      if (i !== s.memoIndex) { creditView(now); s.memoIndex = i; }
      return s.memoIndex;
    },
    delayRemaining(now = clock()) { return Math.max(0, s.delayEnd - now); },
    recallElapsed(now = clock()) { return Math.max(0, now - s.recallStart); },

    /** Advance time-driven transitions. Returns true if the phase changed. */
    tick(now = clock()) {
      const before = s.phase;
      if (s.phase === "delay" && now >= s.delayEnd) {
        enterRecall(s.delayEnd);
      }
      return s.phase !== before;
    },

    skipDelay(now = clock()) { if (s.phase === "delay") enterRecall(now); },

    /**
     * Type one letter A–X into the active section. Never switches section on its own:
     * that would reveal how many letters the section expects. The user switches explicitly.
     */
    type(letter) {
      if (s.phase !== "recall") return false;
      letter = String(letter).toUpperCase();
      if (letter.length !== 1 || !LETTERS.includes(letter)) return false;
      const k = s.active;
      if (s.recall[k].length >= MAX_LETTERS) return false;
      s.recall[k].push(letter);
      return true;
    },

    /** Delete the last letter of the active section. */
    backspace() {
      if (s.phase !== "recall") return false;
      return s.recall[s.active].pop() !== undefined;
    },

    /** Move recall focus to a section (Edges / Corners switch). */
    focus(section) {
      if (s.phase === "recall" && s.drill.recallSections.includes(section)) s.active = section;
    },

    /** The section after the active one, or null if the active one is last. */
    nextSection() {
      const order = s.drill?.recallSections ?? [];
      return order[order.indexOf(s.active) + 1] ?? null;
    },

    /** Submit recall (allowed with fewer letters than expected) and build the attempt record. */
    check(now = clock()) {
      if (s.phase !== "recall") return null;
      s.recallMs = Math.max(0, now - s.recallStart);
      const memo = {}, recall = {};
      for (const k of s.drill.recallSections) {
        memo[k] = s.drill.memo[k].join("");
        recall[k] = s.recall[k].join("");
      }
      if (s.drill.mode === "trace") return checkTrace(memo, recall);
      const score = scoreAttempt(memo, recall);
      const attempt = {
        id: newId(),
        ts: timestamp(),
        settings: { quiz: effectiveQuiz(cfg), scope: cfg.scope, colours: cfg.colours, letters: cfg.letters, oneAtATime: cfg.oneAtATime, memoOrder: cfg.memoOrder, recallOrder: cfg.recallOrder, ...s.drill.buffers },
        scramble: s.drill.scrambleStatus === "ready" ? s.drill.scramble : null,
        memo, recall,
        memoMs: Math.round(s.memoMs),
        recallMs: Math.round(s.recallMs),
        correct: score.correct,
        total: score.total,
        success: score.success,
      };
      if (s.itemViewMs) attempt.itemViewMs = s.itemViewMs.map((ms) => Math.round(ms));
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
