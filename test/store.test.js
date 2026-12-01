import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore, memoryStorage, SETTINGS_KEY, ATTEMPTS_KEY } from "../src/stats/store.js";
import { todaySummary, dayKey } from "../src/stats/summary.js";
import { DEFAULT_SETTINGS } from "../src/drill/session.js";

const attempt = (over = {}) => ({
  id: "a1", ts: "2026-11-28T10:00:00.000Z",
  settings: { quiz: "both", scope: "full", colours: true, letters: false, oneAtATime: false },
  scramble: null,
  memo: { edges: "ALJF", corners: "DK" }, recall: { edges: "ALJF", corners: "DK" },
  memoMs: 20000, recallMs: 5000, correct: 6, total: 6, success: true, ...over,
});

test("settings: defaults, round-trip, invalid data ignored", () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  assert.deepEqual(store.loadSettings(), DEFAULT_SETTINGS);
  store.saveSettings({ ...DEFAULT_SETTINGS, scope: "D", letters: true, oneAtATime: true });
  assert.deepEqual(createStore(storage).loadSettings(), { ...DEFAULT_SETTINGS, scope: "D", letters: true, oneAtATime: true });
  storage.setItem(SETTINGS_KEY, "{not json");
  assert.deepEqual(createStore(storage).loadSettings(), DEFAULT_SETTINGS);
});

test("settings saved before the colours/letters toggles migrate without crashing", () => {
  const old = { quiz: "edges", scope: "U", presentation: "stickers", pairs: false, showScramble: true, timeLimitS: 30, recallDelayS: 15 };
  const storage = memoryStorage({ [SETTINGS_KEY]: JSON.stringify(old) });
  const store = createStore(storage);
  const s = store.loadSettings();
  assert.deepEqual(s, { ...DEFAULT_SETTINGS, quiz: "edges", scope: "U", colours: true, letters: true, pairs: false,
    showScramble: true, recallDelayS: 15 });
  store.saveSettings(s);
  const saved = JSON.parse(storage.getItem(SETTINGS_KEY));
  assert.ok(!("timeLimitS" in saved) && !("presentation" in saved), "removed settings are dropped on save");
  storage.setItem(SETTINGS_KEY, JSON.stringify({ presentation: "letters" }));
  assert.deepEqual(createStore(storage).loadSettings(), { ...DEFAULT_SETTINGS, colours: false, letters: true });
});

test("attempts: optional itemViewMs round-trips; old attempts without it still load", () => {
  const storage = memoryStorage({ [ATTEMPTS_KEY]: JSON.stringify([
    attempt({ id: "old", settings: { quiz: "both", scope: "full", presentation: "stickers" } }),
    attempt({ id: "bad", itemViewMs: "nope" }),
  ]) });
  const store = createStore(storage);
  const list = store.loadAttempts();
  assert.deepEqual(list.map((a) => a.id), ["old", "bad"]);
  assert.ok(!("itemViewMs" in list[1]), "malformed optional field dropped, attempt kept");
  store.addAttempt(attempt({ id: "new", itemViewMs: [1200, 800, 0, 3100, 450, 900] }));
  const again = createStore(storage).loadAttempts();
  assert.deepEqual(again.find((a) => a.id === "new").itemViewMs, [1200, 800, 0, 3100, 450, 900]);
});

test("attempts: append, persist, update", () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  assert.deepEqual(store.loadAttempts(), []);
  store.addAttempt(attempt());
  store.addAttempt(attempt({ id: "a2" }));
  assert.equal(store.updateAttempt("a2", { scramble: "R U" }), true);
  assert.equal(store.updateAttempt("nope", { scramble: "x" }), false);
  const again = createStore(storage).loadAttempts();
  assert.deepEqual(again.map((a) => a.id), ["a1", "a2"]);
  assert.equal(again[1].scramble, "R U");
  assert.deepEqual(JSON.parse(storage.getItem(ATTEMPTS_KEY))[0], attempt());
  assert.throws(() => store.addAttempt({ id: 1 }));
});

test("attempts: corrupt data never crashes", () => {
  const storage = memoryStorage({ [ATTEMPTS_KEY]: "garbage" });
  assert.deepEqual(createStore(storage).loadAttempts(), []);
  storage.setItem(ATTEMPTS_KEY, JSON.stringify([attempt(), { junk: true }, null]));
  assert.deepEqual(createStore(storage).loadAttempts().map((a) => a.id), ["a1"]);
});

test("storage failures are swallowed", () => {
  const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("quota"); } };
  const store = createStore(broken);
  assert.deepEqual(store.loadSettings(), DEFAULT_SETTINGS);
  assert.equal(store.saveSettings(DEFAULT_SETTINGS), false);
  assert.equal(store.addAttempt(attempt()), false);
  assert.equal(store.loadAttempts().length, 1, "kept in memory for this session");
});

test("todaySummary: count, accuracy, average memo for the local day", () => {
  const now = new Date(2026, 10, 28, 18, 0);
  const today = (h) => new Date(2026, 10, 28, h).toISOString();
  const list = [
    attempt({ ts: today(9), correct: 6, total: 6, memoMs: 20000 }),
    attempt({ ts: today(10), correct: 3, total: 6, memoMs: 30000 }),
    attempt({ ts: new Date(2026, 10, 27, 23).toISOString(), correct: 0, total: 10, memoMs: 1 }),
  ];
  assert.deepEqual(todaySummary(list, now), { count: 2, accuracy: 0.75, avgMemoMs: 25000 });
  assert.deepEqual(todaySummary([], now), { count: 0, accuracy: null, avgMemoMs: null });
  assert.equal(dayKey(new Date(2026, 0, 5, 1)), "2026-01-05");
});

test("todaySummary: per mode; trace accuracy is the share of valid answers", () => {
  const now = new Date(2026, 10, 28, 18, 0);
  const ts = new Date(2026, 10, 28, 9).toISOString();
  const list = [
    attempt({ ts, correct: 6, total: 6, memoMs: 20000 }),
    attempt({ ts, mode: "trace", correct: 1, total: 2, success: false, memoMs: 40000 }),
    attempt({ ts, mode: "trace", correct: 2, total: 2, success: true, memoMs: 60000 }),
  ];
  assert.deepEqual(todaySummary(list, now), { count: 1, accuracy: 1, avgMemoMs: 20000 });
  assert.deepEqual(todaySummary(list, now, "trace"), { count: 2, accuracy: 0.5, avgMemoMs: 50000 });
});

test("intro popup: not seen until marked, then remembered", () => {
  const storage = memoryStorage();
  assert.equal(createStore(storage).introSeen(), false);
  createStore(storage).markIntroSeen();
  assert.equal(createStore(storage).introSeen(), true);
});
