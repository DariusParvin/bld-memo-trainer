// Scramble verification (spec §10): needs the cubing devDependency (npm install).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createScrambler, fromCubingModules, toPatternData, verifyScramble } from "../src/scramble/scrambler.js";
import { generateState, mulberry32, SCOPES } from "../src/cube/generate.js";
import { solvedState, fromFacelets } from "../src/cube/state.js";
import { faceletsFromScramble, parseMoves } from "../src/cube/moves.js";

let mods = null;
try {
  mods = await Promise.all([import("cubing/puzzles"), import("cubing/kpuzzle"), import("cubing/search")]);
} catch {
  // cubing not installed: the cubing-dependent tests are skipped.
}
const skip = mods ? false : "cubing devDependency not installed (run npm install)";
const nodeLoader = () => fromCubingModules(...mods);


test("toPatternData matches cubing.js for real move sequences", { skip }, async () => {
  const { kpuzzle } = await nodeLoader();
  const rng = mulberry32(3);
  const faces = "UDLRFB";
  for (let n = 0; n < 100; n++) {
    const alg = Array.from({ length: 20 }, () => faces[Math.floor(rng() * 6)] + ["", "'", "2"][Math.floor(rng() * 3)]).join(" ");
    const ours = toPatternData(fromFacelets(faceletsFromScramble(alg)));
    const theirs = kpuzzle.defaultPattern().applyAlg(alg).patternData;
    for (const orbit of ["EDGES", "CORNERS"]) {
      assert.deepEqual(ours[orbit].pieces, theirs[orbit].pieces, `${orbit} pieces for ${alg}`);
      assert.deepEqual(ours[orbit].orientation, theirs[orbit].orientation, `${orbit} orientation for ${alg}`);
    }
  }
});

test("verifyScramble", () => {
  assert.ok(verifyScramble(solvedState(), ""));
  assert.ok(verifyScramble(fromFacelets(faceletsFromScramble("R U")), "R U"));
  assert.ok(!verifyScramble(fromFacelets(faceletsFromScramble("R U")), "U R"));
  assert.ok(!verifyScramble(solvedState(), "x y"));
});

for (const scope of SCOPES) {
  test(`scramble (${scope}): applying it to a solved cube reproduces the state`, { skip }, async () => {
    const scrambler = createScrambler({ load: nodeLoader });
    const rng = mulberry32(500 + SCOPES.indexOf(scope));
    for (let n = 0; n < 40; n++) {
      const state = generateState(scope, rng);
      const scr = await scrambler.scramble(state);
      // face turns only: our parser rejects anything else (wide/slice/rotations)
      for (const m of parseMoves(scr)) assert.match(m.face, /^[UDLRFB]$/);
      assert.ok(parseMoves(scr).length <= 30, `length ${parseMoves(scr).length}`);
      assert.deepEqual(fromFacelets(faceletsFromScramble(scr)), state, scr);
    }
  });
}

test("prefetch: scramble() returns the cached promise, solved state -> empty scramble", { skip }, async () => {
  let loads = 0;
  const scrambler = createScrambler({ load: () => { loads++; return nodeLoader(); } });
  await scrambler.warmUp();
  const next = generateState("full", mulberry32(9));
  scrambler.prefetch(next);
  const a = scrambler.scramble(next);
  const b = scrambler.scramble({ ...next });
  assert.equal(a, b, "same promise for the same state");
  assert.ok(verifyScramble(next, await a));
  assert.equal(await scrambler.scramble(solvedState()), "");
  assert.equal(loads, 1, "cubing.js loaded once");
});

test("scrambler surfaces loader failures and retries later", async () => {
  let fail = true;
  const scrambler = createScrambler({
    load: async () => {
      if (fail) throw new Error("offline");
      return { kpuzzle: {}, KPattern: class {}, solve: async () => ({ toString: () => "U'" }) };
    },
  });
  const state = fromFacelets(faceletsFromScramble("U"));
  await assert.rejects(scrambler.scramble(state), /offline/);
  fail = false;
  assert.equal(await scrambler.scramble(state), "U");
});

test("scrambler times out if the solver never answers, and does not cache the failure", async () => {
  let hang = true;
  const scrambler = createScrambler({
    timeoutMs: 50,
    load: async () => ({
      kpuzzle: {}, KPattern: class {},
      solve: () => (hang ? new Promise(() => {}) : Promise.resolve({ toString: () => "U'" })),
    }),
  });
  const state = fromFacelets(faceletsFromScramble("U"));
  await assert.rejects(scrambler.scramble(state), /timed out/);
  hang = false;
  assert.equal(await scrambler.scramble(state), "U");
});

test("scrambler rejects a solver result that doesn't reproduce the state", async () => {
  const scrambler = createScrambler({
    load: async () => ({ kpuzzle: {}, KPattern: class {}, solve: async () => ({ toString: () => "R" }) }),
  });
  await assert.rejects(scrambler.scramble(fromFacelets(faceletsFromScramble("U"))), /verification failed/);
});
