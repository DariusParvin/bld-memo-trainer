import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createSession, generateDrill, normalizeSettings, effectiveQuiz, quizSections, recallSections, memoItems, DEFAULT_SETTINGS,
} from "../src/drill/session.js";
import { mulberry32 } from "../src/cube/generate.js";

const fakeClock = () => {
  let t = 1000;
  const clock = () => t;
  clock.advance = (ms) => { t += ms; };
  return clock;
};

const mk = (settings = {}, extra = {}) => {
  const clock = fakeClock();
  const generated = [];
  const session = createSession({
    settings: { ...DEFAULT_SETTINGS, ...settings }, rng: mulberry32(42), clock,
    timestamp: () => "2026-11-28T10:00:00.000Z", onDrillGenerated: (d) => generated.push(d), ...extra,
  });
  return { session, clock, generated };
};

const typeAll = (session, letters) => [...letters].forEach((l) => session.type(l));

test("normalizeSettings fills defaults and rejects invalid values", () => {
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
  const s = normalizeSettings({ quiz: "edges", scope: "bogus", recallDelayS: 30, pairs: false, oneAtATime: "yes" });
  assert.equal(s.quiz, "edges"); assert.equal(s.scope, "full");
  assert.equal(s.recallDelayS, 30); assert.equal(s.pairs, false); assert.equal(s.oneAtATime, false);
});

test("defaults: colours on, letters off, one-at-a-time off, no time limit", () => {
  assert.equal(DEFAULT_SETTINGS.colours, true);
  assert.equal(DEFAULT_SETTINGS.letters, false);
  assert.equal(DEFAULT_SETTINGS.oneAtATime, false);
  assert.ok(!("timeLimitS" in DEFAULT_SETTINGS));
  assert.ok(!("presentation" in DEFAULT_SETTINGS));
});

test("normalizeSettings: colours and letters can't both be off", () => {
  assert.deepEqual(
    [normalizeSettings({ colours: false, letters: false })].map((s) => [s.colours, s.letters]), [[true, false]]);
  const s = normalizeSettings({ colours: false, letters: true });
  assert.equal(s.colours, false); assert.equal(s.letters, true);
});

test("normalizeSettings migrates the old presentation setting and drops the time limit", () => {
  const st = normalizeSettings({ presentation: "stickers", timeLimitS: 60, pairs: false });
  assert.equal(st.colours, true); assert.equal(st.letters, true); assert.equal(st.pairs, false);
  assert.ok(!("timeLimitS" in st)); assert.ok(!("presentation" in st));
  const lt = normalizeSettings({ presentation: "letters" });
  assert.equal(lt.colours, false); assert.equal(lt.letters, true);
  // explicit new fields win over a stale presentation field
  const both = normalizeSettings({ presentation: "letters", colours: true, letters: false });
  assert.equal(both.colours, true); assert.equal(both.letters, false);
  assert.deepEqual(normalizeSettings({ presentation: "bogus" }), DEFAULT_SETTINGS);
});

test("E slice forces edges", () => {
  assert.equal(effectiveQuiz({ scope: "E", quiz: "corners" }), "edges");
  assert.deepEqual(quizSections({ scope: "E", quiz: "both" }), ["edges"]);
  assert.deepEqual(quizSections({ scope: "full", quiz: "both" }), ["edges", "corners"], "memo: edges first by default");
  assert.deepEqual(recallSections({ scope: "full", quiz: "both" }), ["corners", "edges"], "recall: corners first by default");
  assert.deepEqual(quizSections({ scope: "full", quiz: "both", memoOrder: "corners" }), ["corners", "edges"]);
  assert.deepEqual(recallSections({ scope: "full", quiz: "both", recallOrder: "edges" }), ["edges", "corners"]);
  assert.deepEqual(recallSections({ scope: "E", quiz: "both" }), ["edges"]);
  assert.deepEqual(quizSections({ scope: "full", quiz: "edges", memoOrder: "corners" }), ["edges"]);
  const d = generateDrill({ scope: "E", quiz: "both" }, mulberry32(1));
  assert.deepEqual(d.sections, ["edges"]);
  assert.equal(d.memo.corners, undefined);
});

test("generateDrill never returns an empty memo (regenerates silently)", () => {
  const rng = mulberry32(7);
  for (const scope of ["full", "U", "E", "D"]) {
    for (const quiz of ["both", "edges", "corners"]) {
      for (let i = 0; i < 300; i++) {
        const d = generateDrill({ scope, quiz }, rng);
        assert.ok(d.sections.some((k) => d.memo[k].length > 0), `${scope}/${quiz}`);
      }
    }
  }
});

test("full flow: home -> memo -> recall -> result -> next", () => {
  const { session, clock, generated } = mk();
  assert.equal(session.phase, "home");
  session.prepare();
  assert.equal(generated.length, 1);
  const first = session.upcoming;
  session.start();
  assert.equal(session.phase, "memo");
  assert.equal(session.state.drill, first);
  assert.equal(generated.length, 2, "next drill pre-generated at memo start");
  clock.advance(12345);
  assert.equal(session.memoElapsed(), 12345);
  session.endMemo();
  assert.equal(session.phase, "recall");
  const { memo } = session.state.drill;
  assert.equal(session.state.active, session.state.drill.memo.corners.length ? "corners" : "edges");
  session.focus("corners");
  typeAll(session, memo.corners.join(""));
  session.focus("edges");
  typeAll(session, memo.edges.join(""));
  clock.advance(5000);
  const a = session.check();
  assert.equal(session.phase, "result");
  assert.equal(a.memoMs, 12345); assert.equal(a.recallMs, 5000);
  assert.equal(a.correct, a.total); assert.ok(a.success);
  assert.equal(a.ts, "2026-11-28T10:00:00.000Z");
  assert.deepEqual(a.settings, { quiz: "both", scope: "full", colours: true, letters: false, oneAtATime: false, memoOrder: "edges", recallOrder: "corners", edgeBuffer: "B", cornerBuffer: "E" });
  assert.ok(!("itemViewMs" in a), "no per-item timing unless one-at-a-time");
  assert.deepEqual(a.memo, { edges: memo.edges.join(""), corners: memo.corners.join("") });
  assert.deepEqual(a.recall, a.memo);
  assert.equal(a.scramble, null);
  const upcoming = session.upcoming;
  session.next();
  assert.equal(session.phase, "memo");
  assert.equal(session.state.drill, upcoming);
});

test("attempt records the scramble when it was ready", () => {
  const { session } = mk();
  session.start();
  session.state.drill.scramble = "R U R'";
  session.state.drill.scrambleStatus = "ready";
  session.endMemo();
  assert.equal(session.check().scramble, "R U R'");
});

test("recall never switches section on its own; switching is explicit", () => {
  const { session } = mk({ recallOrder: "edges" });
  session.start();
  const { memo } = session.state.drill;
  session.endMemo();
  assert.equal(session.state.active, "edges");
  assert.equal(session.nextSection(), "corners");
  typeAll(session, memo.edges.join(""));
  assert.equal(session.state.active, "edges", "full section does not auto-advance");
  session.type("A"); // extra letter stays in edges
  assert.equal(session.state.recall.edges.length, memo.edges.length + 1);
  session.backspace();
  assert.equal(session.state.recall.edges.length, memo.edges.length);
  session.focus("corners");
  assert.equal(session.state.active, "corners");
  assert.equal(session.nextSection(), null);
  session.backspace(); // empty corners: nothing to delete, does not cross back
  assert.equal(session.state.active, "corners");
  assert.equal(session.state.recall.edges.length, memo.edges.length);
  session.type("C");
  assert.deepEqual(session.state.recall.corners, ["C"]);
  session.focus("edges");
  assert.equal(session.state.active, "edges");
});

test("type ignores invalid letters, accepts lowercase, and caps extras", () => {
  const { session } = mk({ quiz: "edges" });
  session.start();
  session.endMemo();
  assert.equal(session.type("Y"), false);
  assert.equal(session.type("1"), false);
  assert.equal(session.type("b"), true);
  assert.deepEqual(session.state.recall.edges, ["B"]);
  for (let i = 0; i < 100; i++) session.type("A");
  assert.equal(session.state.recall.edges.length, 30, "fixed cap, independent of memo length");
});

test("check allowed with fewer letters; scoring counts misses", () => {
  const { session } = mk({ quiz: "corners" });
  session.start();
  session.endMemo();
  const a = session.check();
  assert.equal(a.correct, 0);
  assert.equal(a.total, session.state.drill.memo.corners.length);
  assert.ok(!a.success);
  assert.deepEqual(Object.keys(a.memo), ["corners"]);
});

test("memo timer only counts up; tick never ends memo", () => {
  const { session, clock } = mk();
  session.start();
  clock.advance(10 * 60 * 1000);
  assert.equal(session.tick(), false);
  assert.equal(session.phase, "memo");
  assert.equal(session.memoElapsed(), 600000);
});

test("memoItems: edges then corners as one sequence", () => {
  const drill = { sections: ["edges", "corners"], memo: { edges: ["A", "B"], corners: ["C"] } };
  assert.deepEqual(memoItems(drill), [
    { section: "edges", letter: "A", i: 0 }, { section: "edges", letter: "B", i: 1 }, { section: "corners", letter: "C", i: 0 },
  ]);
});

test("one at a time: navigation is clamped and view time per item is recorded", () => {
  const { session, clock } = mk({ oneAtATime: true });
  session.start();
  const n = memoItems(session.state.drill).length;
  assert.ok(n >= 3);
  assert.equal(session.state.memoIndex, 0);
  assert.equal(session.viewItem(-1), 0, "clamped at the start");
  clock.advance(1000);
  assert.equal(session.viewItem(1), 1);
  clock.advance(2500);
  assert.equal(session.viewItem(0), 0, "back");
  clock.advance(500);
  assert.equal(session.viewItem(n + 5), n - 1, "clamped at the end");
  clock.advance(4000);
  session.endMemo();
  assert.equal(session.viewItem(0), n - 1, "no navigation after memo");
  clock.advance(1000);
  const a = session.check();
  assert.equal(a.itemViewMs.length, n);
  assert.equal(a.itemViewMs[0], 1500);
  assert.equal(a.itemViewMs[1], 2500);
  assert.equal(a.itemViewMs[n - 1], 4000);
  assert.equal(a.itemViewMs.reduce((x, y) => x + y, 0), a.memoMs, "view times add up to memo time");
  assert.equal(a.settings.oneAtATime, true);
  // next drill starts again at item 0 with fresh timings
  session.next();
  assert.equal(session.state.memoIndex, 0);
  assert.ok(session.state.itemViewMs.every((x) => x === 0));
});

test("recall delay: countdown, expiry and skip", () => {
  const { session, clock } = mk({ recallDelayS: 15 });
  session.start();
  clock.advance(4000);
  session.endMemo();
  assert.equal(session.phase, "delay");
  assert.equal(session.state.memoMs, 4000);
  clock.advance(5000);
  assert.equal(session.delayRemaining(), 10000);
  assert.equal(session.tick(), false);
  clock.advance(10000);
  assert.equal(session.tick(), true);
  assert.equal(session.phase, "recall");

  session.check();
  session.next();
  session.endMemo();
  assert.equal(session.phase, "delay");
  session.skipDelay();
  assert.equal(session.phase, "recall");
});

test("setSettings regenerates the upcoming drill when scope/quiz changes", () => {
  const { session, generated } = mk();
  session.prepare();
  session.setSettings({ letters: true, oneAtATime: true });
  assert.equal(generated.length, 1);
  session.setSettings({ scope: "U" });
  assert.equal(generated.length, 2);
  session.start();
  assert.equal(session.state.drill, generated[1]);
  assert.deepEqual(session.check(), null, "check only in recall");
});

test("home() abandons the drill; actions outside their phase are no-ops", () => {
  const { session } = mk();
  assert.equal(session.type("A"), false);
  session.endMemo();
  assert.equal(session.phase, "home");
  session.start();
  session.home();
  assert.equal(session.phase, "home");
  assert.equal(session.state.drill, null);
});

test("trace mode: the drill records its mode; typing the app's trace is valid", () => {
  const { session } = mk({ mode: "trace", oneAtATime: true });
  session.start();
  assert.equal(session.state.drill.mode, "trace");
  assert.equal(session.state.itemViewMs, null, "one-at-a-time timing is memo-only");
  const { memo } = session.state.drill;
  session.endMemo();
  assert.equal(session.state.active, session.state.drill.memo.corners.length ? "corners" : "edges");
  session.focus("corners");
  typeAll(session, memo.corners.join(""));
  session.focus("edges");
  typeAll(session, memo.edges.join(""));
  const a = session.check();
  assert.equal(a.mode, "trace");
  assert.deepEqual(a.settings, { quiz: "both", scope: "full", mode: "trace", memoOrder: "edges", recallOrder: "corners", edgeBuffer: "B", cornerBuffer: "E" });
  assert.ok(a.success);
  assert.equal(a.correct, 2); assert.equal(a.total, 2);
  assert.ok(session.state.result.sim.solved);
});

test("trace mode: a wrong answer fails with a first error; mode switch keeps memo mode intact", () => {
  const { session } = mk({ mode: "trace", quiz: "edges" });
  session.start();
  session.endMemo();
  const a = session.check(); // nothing typed
  const { sim } = session.state.result;
  assert.equal(a.success, sim.solved);
  if (!sim.solved) assert.equal(sim.sections.edges.firstError.index, 0);
  session.setSettings({ mode: "memo" });
  session.next();
  assert.equal(session.state.drill.mode, "memo");
  session.endMemo();
  const memoAttempt = session.check();
  assert.ok(session.state.result.score, "memo mode scores as before");
  assert.ok(!("mode" in memoAttempt));
});

test("normalizeSettings: mode defaults to memo and rejects unknown values", () => {
  assert.equal(normalizeSettings({}).mode, "memo");
  assert.equal(normalizeSettings({ mode: "trace" }).mode, "trace");
  assert.equal(normalizeSettings({ mode: "blind" }).mode, "memo");
});

test("buffer stickers: normalized, used for the app's trace and for checking", async () => {
  const { trace } = await import("../src/cube/trace.js");
  const { simulate } = await import("../src/cube/simulate.js");
  const { toFacelets } = await import("../src/cube/state.js");
  assert.equal(normalizeSettings({}).cornerBuffer, "E");
  assert.equal(normalizeSettings({}).edgeBuffer, "B");
  assert.equal(normalizeSettings({ cornerBuffer: "E", edgeBuffer: "M" }).cornerBuffer, "E");
  assert.equal(normalizeSettings({ cornerBuffer: "C" }).cornerBuffer, "E", "only stickers of the buffer piece");
  assert.equal(normalizeSettings({ edgeBuffer: "A" }).edgeBuffer, "B");

  // the memo is traced from the chosen sticker
  const d = generateDrill({ ...DEFAULT_SETTINGS, cornerBuffer: "E", edgeBuffer: "M" }, mulberry32(5));
  assert.deepEqual(d.buffers, { edgeBuffer: "M", cornerBuffer: "E" });
  const f = toFacelets(d.state);
  assert.deepEqual(d.memo, { edges: trace(f, d.buffers).edges, corners: trace(f, d.buffers).corners });

  // trace mode with buffer E: the E trace passes; the A trace (when different) fails
  const { session } = mk({ mode: "trace", quiz: "corners", cornerBuffer: "E" });
  let tried = 0;
  for (let n = 0; n < 50 && tried < 5; n++) {
    session.start();
    const st = toFacelets(session.state.drill.state);
    const fromA = trace(st).corners, fromE = trace(st, { cornerBuffer: "E" }).corners;
    assert.deepEqual(session.state.drill.memo.corners, fromE);
    // skip cubes where the A trace happens to solve from E too (e.g. nothing to trace)
    if (simulate(st, { corners: fromA }, { cornerBuffer: "E" }).solved) { session.home(); continue; }
    tried++;
    session.endMemo();
    typeAll(session, fromA.join(""));
    const bad = session.check();
    assert.equal(bad.success, false, "A trace fails when the buffer sticker is E");
    assert.equal(bad.settings.cornerBuffer, "E");
    session.next(); session.endMemo();
    typeAll(session, session.state.drill.memo.corners.join(""));
    assert.ok(session.check().success, "E trace passes");
    session.home();
  }
  assert.ok(tried > 0);
});

test("setSettings regenerates the upcoming drill when a buffer sticker changes", () => {
  const { session } = mk();
  const before = session.prepare();
  session.setSettings({ cornerBuffer: "R" });
  assert.notEqual(session.upcoming, before);
  assert.equal(session.upcoming.buffers.cornerBuffer, "R");
});

test("orders: memo edges first and recall corners first by default; each switchable", () => {
  const cases = [
    [{}, "edges", "corners"],
    [{ memoOrder: "corners" }, "corners", "corners"],
    [{ recallOrder: "edges" }, "edges", "edges"],
    [{ memoOrder: "corners", recallOrder: "edges" }, "corners", "edges"],
  ];
  for (const [settings, memoFirst, recallFirst] of cases) {
    const { session } = mk(settings);
    session.start();
    const d = session.state.drill;
    assert.equal(d.sections[0], memoFirst, JSON.stringify(settings));
    assert.equal(d.recallSections[0], recallFirst, JSON.stringify(settings));
    const items = memoItems(d);
    if (d.memo[memoFirst].length) assert.equal(items[0].section, memoFirst, "memo items follow the memo order");
    session.endMemo();
    if (d.memo[recallFirst].length) assert.equal(session.state.active, recallFirst, "recall opens on the recall order's first section");
    assert.equal(session.nextSection(), d.recallSections[1]);
    assert.deepEqual(Object.keys(session.check().recall), d.recallSections);
  }
  const { session } = mk();
  const before = session.prepare();
  session.setSettings({ recallOrder: "edges" });
  assert.notEqual(session.upcoming, before, "changing an order regenerates the upcoming drill");
  assert.deepEqual(session.upcoming.recallSections, ["edges", "corners"]);
  assert.deepEqual(session.upcoming.sections, ["edges", "corners"]);
  assert.equal(normalizeSettings({ memoOrder: "sideways" }).memoOrder, "edges");
});
