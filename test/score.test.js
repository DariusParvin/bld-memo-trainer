import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreSection, scoreAttempt, align } from "../src/drill/score.js";

test("exact match", () => {
  const s = scoreSection("ALJFWT", "ALJFWT");
  assert.equal(s.correct, 6); assert.equal(s.total, 6); assert.equal(s.extra, 0);
  assert.ok(s.success);
  assert.deepEqual(s.mistakes, []);
  assert.deepEqual(s.recallOk, [true, true, true, true, true, true]);
});

test("single wrong letter", () => {
  const s = scoreSection("ALJFWT", "ALJJWT");
  assert.equal(s.correct, 5); assert.ok(!s.success);
  assert.deepEqual(s.mistakes, ["Wrote J instead of F"]);
  assert.deepEqual(s.recallOk, [true, true, true, false, true, true]);
});

test("adjacent swap", () => {
  const s = scoreSection("ALJFWTCXNPH", "ALJFWTCNXPH");
  assert.equal(s.correct, 9); assert.equal(s.total, 11);
  assert.deepEqual(s.mistakes, ["Swapped X and N"]);
  assert.deepEqual(s.recallOk.map((x) => (x ? 1 : 0)), [1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1]);
});

test("missing letter", () => {
  const s = scoreSection("ALJFWT", "ALJWT");
  assert.equal(s.correct, 5); assert.equal(s.extra, 0); assert.ok(!s.success);
  assert.deepEqual(s.mistakes, ["Missed F"]);
});

test("missing letter at the end (submitted early)", () => {
  const s = scoreSection("ALJFWT", "ALJF");
  assert.equal(s.correct, 4);
  assert.deepEqual(s.mistakes, ["Missed W", "Missed T"]);
});

test("extra letter", () => {
  const s = scoreSection("ALJFWT", "ALJQFWT");
  assert.equal(s.correct, 6); assert.equal(s.extra, 1);
  assert.ok(!s.success, "100% but extra letters is not a success");
  assert.deepEqual(s.mistakes, ["Extra Q"]);
  assert.deepEqual(s.recallOk, [true, true, true, false, true, true, true]);
});

test("empty recall", () => {
  const s = scoreSection("DKSG", "");
  assert.equal(s.correct, 0); assert.equal(s.total, 4);
  assert.deepEqual(s.mistakes, ["Missed D", "Missed K", "Missed S", "Missed G"]);
  assert.deepEqual(s.recallOk, []);
});

test("empty expected and empty recall is a success", () => {
  const s = scoreSection("", "");
  assert.ok(s.success); assert.equal(s.total, 0);
});

test("repeated letters do not count as swaps", () => {
  // "BB" reversed is still "BB": no swap op should appear.
  assert.ok(align("ABBC", "ABBC").every((o) => o.type === "match"));
});

test("scoreAttempt sums sections", () => {
  const r = scoreAttempt({ edges: "ALJFWTCXNPH", corners: "DKSGPW" }, { edges: "ALJFWTCNXPH", corners: "DKSGPW" });
  assert.equal(r.correct, 15); assert.equal(r.total, 17);
  assert.ok(!r.success);
  assert.ok(Math.abs(r.accuracy - 15 / 17) < 1e-12);
  assert.deepEqual(r.sections.corners.mistakes, []);
  const ok = scoreAttempt({ edges: "AB", corners: "CD" }, { edges: "AB", corners: "CD" });
  assert.ok(ok.success); assert.equal(ok.accuracy, 1);
  const missingKey = scoreAttempt({ edges: "AB" }, {});
  assert.equal(missingKey.correct, 0);
});
