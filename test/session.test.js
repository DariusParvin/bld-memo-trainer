import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createSession, generateDrill, normalizeSettings, effectiveQuiz, quizSections, DEFAULT_SETTINGS,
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
  const s = normalizeSettings({ quiz: "edges", scope: "bogus", timeLimitS: 45, recallDelayS: 30, pairs: false });
  assert.equal(s.quiz, "edges"); assert.equal(s.scope, "full");
  assert.equal(s.timeLimitS, 0); assert.equal(s.recallDelayS, 30); assert.equal(s.pairs, false);
});

test("E slice forces edges", () => {
  assert.equal(effectiveQuiz({ scope: "E", quiz: "corners" }), "edges");
  assert.deepEqual(quizSections({ scope: "E", quiz: "both" }), ["edges"]);
  assert.deepEqual(quizSections({ scope: "full", quiz: "both" }), ["edges", "corners"]);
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
  assert.deepEqual(session.memoClock(), { mode: "up", ms: 12345 });
  session.endMemo();
  assert.equal(session.phase, "recall");
  const { memo } = session.state.drill;
  typeAll(session, memo.edges.join("") + memo.corners.join(""));
  clock.advance(5000);
  const a = session.check();
  assert.equal(session.phase, "result");
  assert.equal(a.memoMs, 12345); assert.equal(a.recallMs, 5000);
  assert.equal(a.correct, a.total); assert.ok(a.success);
  assert.equal(a.ts, "2026-11-28T10:00:00.000Z");
  assert.deepEqual(a.settings, { quiz: "both", scope: "full", presentation: "stickers" });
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

test("recall auto-advances between sections and backspace crosses back", () => {
  const { session } = mk();
  session.start();
  const { memo } = session.state.drill;
  session.endMemo();
  assert.equal(session.state.active, "edges");
  typeAll(session, memo.edges.join(""));
  assert.equal(session.state.active, "corners");
  session.type(memo.corners[0]);
  assert.deepEqual(session.state.recall.corners, [memo.corners[0]]);
  session.backspace();
  assert.deepEqual(session.state.recall.corners, []);
  session.backspace(); // corners empty -> deletes the last edge letter
  assert.equal(session.state.active, "edges");
  assert.equal(session.state.recall.edges.length, memo.edges.length - 1);
  // focus moves back by tap
  session.type("A"); // refills edges -> advances
  assert.equal(session.state.active, "corners");
  session.focus("edges");
  assert.equal(session.state.active, "edges");
  // typing into a full section moves on to the next non-full section
  session.type("C");
  assert.deepEqual(session.state.recall.corners, ["C"]);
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
  assert.equal(session.state.recall.edges.length, session.state.drill.memo.edges.length + 6);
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

test("memo time limit counts down and auto-ends memo", () => {
  const { session, clock } = mk({ timeLimitS: 30 });
  session.start();
  clock.advance(10000);
  assert.deepEqual(session.memoClock(), { mode: "down", ms: 20000 });
  assert.equal(session.tick(), false);
  clock.advance(25000);
  assert.equal(session.tick(), true);
  assert.equal(session.phase, "recall");
  assert.equal(session.state.memoMs, 30000);
  clock.advance(2000);
  assert.equal(session.check().recallMs, 7000, "recall timed from the limit expiry");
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

test("time limit + delay: expiry chains into the delay", () => {
  const { session, clock } = mk({ timeLimitS: 30, recallDelayS: 15 });
  session.start();
  clock.advance(31000);
  session.tick();
  assert.equal(session.phase, "delay");
  assert.equal(session.delayRemaining(), 14000);
});

test("setSettings regenerates the upcoming drill when scope/quiz changes", () => {
  const { session, generated } = mk();
  session.prepare();
  session.setSettings({ presentation: "letters" });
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
