import { test } from "node:test";
import assert from "node:assert/strict";
import { typeOptions, filterAttempts, rollingMean, series, metricFor, niceTicks, timeTicks, piecesOf } from "../src/stats/progress.js";

const at = (id, ts, over = {}) => ({
  id, ts, settings: { quiz: "both", scope: "full" },
  memo: { edges: "AB", corners: "CD" }, recall: { edges: "AB", corners: "CD" },
  memoMs: 30000, recallMs: 5000, correct: 4, total: 4, success: true, ...over,
});
const list = [
  at("m1", "2026-12-01T10:00:00Z", { memoMs: 40000, correct: 2, success: false }),
  at("t1", "2026-12-01T11:00:00Z", { mode: "trace", success: false, memoMs: 90000 }),
  at("m2", "2026-12-02T10:00:00Z", { settings: { quiz: "edges", scope: "U" }, memoMs: 20000 }),
  at("m3", "2026-12-03T10:00:00Z", { settings: { quiz: "both", scope: "E" }, memoMs: 10000 }),
  at("t2", "2026-12-04T11:00:00Z", { mode: "trace", success: true, memoMs: 60000 }),
];

test("typeOptions lists each kind with only the scopes that have attempts", () => {
  const [memo, trace] = typeOptions(list);
  assert.deepEqual(memo.options.map((o) => [o.value, o.count]), [["memo", 3], ["memo:full", 1], ["memo:U", 1], ["memo:E", 1]]);
  assert.deepEqual(trace.options.map((o) => [o.value, o.count]), [["trace", 2], ["trace:full", 2]]);
});

test("filterAttempts by kind, scope and pieces; oldest first", () => {
  assert.deepEqual(filterAttempts(list, { type: "memo" }).map((a) => a.id), ["m1", "m2", "m3"]);
  assert.deepEqual(filterAttempts(list, { type: "trace" }).map((a) => a.id), ["t1", "t2"]);
  assert.deepEqual(filterAttempts(list, { type: "memo:U" }).map((a) => a.id), ["m2"]);
  assert.deepEqual(filterAttempts(list, { type: "memo", pieces: "edges" }).map((a) => a.id), ["m2", "m3"], "middle slice counts as edges");
  assert.deepEqual(filterAttempts([...list].reverse(), { type: "memo" }).map((a) => a.id), ["m1", "m2", "m3"]);
  assert.equal(piecesOf(list[3]), "edges");
});

test("rollingMean waits for a full window and skips missing values", () => {
  assert.deepEqual(rollingMean([1, 2, 3, 4, 5, 6], 5), [null, null, null, null, 3, 4]);
  assert.deepEqual(rollingMean([2, null, 4], 2), [null, 2, 4]);
});

test("series: best is lowest time / highest accuracy, means of last 5 and 12, no best for pass/fail", () => {
  const many = Array.from({ length: 12 }, (_, i) => at(`a${i}`, `2026-12-${String(i + 1).padStart(2, "0")}T00:00:00Z`,
    { memoMs: (i + 1) * 1000, correct: i % 2 ? 4 : 2 }));
  const t = series(many, metricFor("memo", "memoMs"));
  assert.equal(t.count, 12);
  assert.equal(t.best, 1000);
  assert.equal(t.last5, 10000);
  assert.equal(t.last12, 6500);
  assert.equal(t.points[4].avg, 3000);
  assert.equal(t.points[3].avg, null);
  const acc = series(many, metricFor("memo", "accuracy"));
  assert.equal(acc.best, 100);
  assert.equal(acc.last5, 80); // attempts 8..12: 100, 50, 100, 50, 100
  const valid = series(filterAttempts(list, { type: "trace" }), metricFor("trace", "valid"));
  assert.equal(valid.best, null);
  assert.deepEqual(valid.points.map((p) => p.v), [0, 100]);
  assert.equal(series([], metricFor("memo", "memoMs")).last5, null);
});

test("metricFor falls back to the kind's first metric", () => {
  assert.equal(metricFor("trace", "accuracy").id, "memoMs");
  assert.equal(metricFor("trace", "memoMs").name, "Trace time");
});

test("niceTicks: round steps from 0 up to at least the max", () => {
  assert.deepEqual(niceTicks(37000), [0, 10000, 20000, 30000, 40000]);
  assert.deepEqual(niceTicks(100), [0, 25, 50, 75, 100]);
  assert.deepEqual(niceTicks(0), [0, 1]);
  const t = niceTicks(123456);
  assert.ok(t[t.length - 1] >= 123456 && t.length <= 6);
});

test("timeTicks: clock-friendly steps", () => {
  assert.deepEqual(timeTicks(108000), [0, 30000, 60000, 90000, 120000]);
  assert.deepEqual(timeTicks(37000), [0, 10000, 20000, 30000, 40000]);
  assert.deepEqual(timeTicks(500), [0, 1000]);
});
