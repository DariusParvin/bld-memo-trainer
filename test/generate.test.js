import { test } from "node:test";
import assert from "node:assert/strict";
import { generateState, mulberry32, scopeSlots, SCOPES } from "../src/cube/generate.js";
import { isLegalState, permParity, toFacelets, fromFacelets } from "../src/cube/state.js";

const N = 10000;

test("mulberry32 is deterministic and in [0,1)", () => {
  const a = mulberry32(42), b = mulberry32(42);
  for (let i = 0; i < 1000; i++) {
    const x = a();
    assert.equal(x, b());
    assert.ok(x >= 0 && x < 1);
  }
  assert.deepEqual(generateState("full", mulberry32(5)), generateState("full", mulberry32(5)));
});

test("scope slots", () => {
  assert.deepEqual(scopeSlots("full"), { corners: [0, 1, 2, 3, 4, 5, 6, 7], edges: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] });
  assert.deepEqual(scopeSlots("U"), { corners: [0, 1, 2, 3], edges: [0, 1, 2, 3] });
  assert.deepEqual(scopeSlots("D"), { corners: [4, 5, 6, 7], edges: [4, 5, 6, 7] });
  assert.deepEqual(scopeSlots("E"), { corners: [], edges: [8, 9, 10, 11] });
  assert.throws(() => scopeSlots("M"));
});

for (const scope of SCOPES) {
  test(`generator (${scope}): ${N} samples are legal, out-of-scope solved, roughly uniform`, () => {
    const rng = mulberry32(1000 + SCOPES.indexOf(scope));
    const { corners, edges } = scopeSlots(scope);
    const cCount = Array.from({ length: 8 }, () => new Array(8).fill(0));
    const eCount = Array.from({ length: 12 }, () => new Array(12).fill(0));
    const coCount = Array.from({ length: 8 }, () => [0, 0, 0]);
    const eoCount = Array.from({ length: 12 }, () => [0, 0]);
    for (let n = 0; n < N; n++) {
      const s = generateState(scope, rng);
      // three constraints
      assert.equal(s.co.reduce((a, b) => a + b, 0) % 3, 0);
      assert.equal(s.eo.reduce((a, b) => a + b, 0) % 2, 0);
      assert.equal(permParity(s.cp), permParity(s.ep));
      assert.ok(isLegalState(s));
      if (scope === "E") assert.equal(permParity(s.ep), 0);
      // out of scope solved
      for (let i = 0; i < 8; i++) if (!corners.includes(i)) { assert.equal(s.cp[i], i); assert.equal(s.co[i], 0); }
      for (let i = 0; i < 12; i++) if (!edges.includes(i)) { assert.equal(s.ep[i], i); assert.equal(s.eo[i], 0); }
      // in-scope pieces stay in scope slots
      for (const i of corners) assert.ok(corners.includes(s.cp[i]));
      for (const i of edges) assert.ok(edges.includes(s.ep[i]));
      for (let i = 0; i < 8; i++) { cCount[i][s.cp[i]]++; coCount[i][s.co[i]]++; }
      for (let i = 0; i < 12; i++) { eCount[i][s.ep[i]]++; eoCount[i][s.eo[i]]++; }
      if (n < 200) assert.deepEqual(fromFacelets(toFacelets(s)), s);
    }
    const near = (count, expected, what) =>
      assert.ok(Math.abs(count - expected) < expected * 0.15, `${what}: ${count} vs ~${expected}`);
    for (const i of corners) {
      for (const p of corners) near(cCount[i][p], N / corners.length, `${scope} corner ${p} in slot ${i}`);
      for (let o = 0; o < 3; o++) near(coCount[i][o], N / 3, `${scope} co=${o} in slot ${i}`);
    }
    for (const i of edges) {
      for (const p of edges) near(eCount[i][p], N / edges.length, `${scope} edge ${p} in slot ${i}`);
      for (let o = 0; o < 2; o++) near(eoCount[i][o], N / 2, `${scope} eo=${o} in slot ${i}`);
    }
  });
}
