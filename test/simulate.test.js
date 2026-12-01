import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate, swapToBuffer, pieceColours, PIECE_TYPES } from "../src/cube/simulate.js";
import { trace } from "../src/cube/trace.js";
import { toFacelets, solvedFacelets, isSolvedFacelets } from "../src/cube/state.js";
import { generateState, mulberry32, SCOPES } from "../src/cube/generate.js";
import { faceletsFromScramble } from "../src/cube/moves.js";
import { FACELET_LETTER } from "../src/cube/scheme.js";

// An alternative tracer: random cycle-break piece and random sticker of it each time.
function randomTrace(f, section, buffer, rng) {
  const { posOf, pieces, pieceOf } = PIECE_TYPES[section];
  const g = f.slice();
  const solved = (pi) => pieces[pi].letters.every((l) => g[posOf[l]] === posOf[l]);
  const out = [];
  for (let guard = 0; guard < 100; guard++) {
    const held = FACELET_LETTER[g[posOf[buffer]]];
    let t;
    if (pieceOf[held] !== pieceOf[buffer]) t = held;
    else {
      const open = pieces.map((_, i) => i).filter((i) => i !== pieceOf[buffer] && !solved(i));
      if (!open.length) return out;
      const p = pieces[open[Math.floor(rng() * open.length)]];
      t = p.letters[Math.floor(rng() * p.letters.length)];
    }
    out.push(t);
    swapToBuffer(g, section, buffer, t);
  }
  throw new Error("random trace did not finish");
}

test("solved cube: no letters is valid; any letter is not", () => {
  const r = simulate(solvedFacelets(), { edges: [], corners: [] });
  assert.ok(r.solved);
  assert.ok(isSolvedFacelets(r.after));
  const bad = simulate(solvedFacelets(), { edges: ["C"], corners: [] });
  assert.ok(!bad.solved);
  assert.deepEqual(bad.sections.edges.firstError, { index: 0, got: "C", held: "B", home: true });
  assert.equal(bad.sections.edges.steps[0], "solved");
  assert.ok(bad.sections.corners.solved);
});

test("only the sections given are checked", () => {
  const f = faceletsFromScramble("R U R' U'");
  const t = trace(f);
  const r = simulate(f, { edges: t.edges });
  assert.deepEqual(Object.keys(r.sections), ["edges"]);
  assert.ok(r.solved);
});

for (const scope of SCOPES) {
  test(`property (${scope}): the app's trace and random alternative traces all validate`, () => {
    const rng = mulberry32(7 + SCOPES.indexOf(scope));
    for (let n = 0; n < 1500; n++) {
      const f = toFacelets(generateState(scope, rng));
      const t = trace(f);
      const r = simulate(f, { edges: t.edges, corners: t.corners });
      assert.ok(r.solved, `app trace ${t.edges.join("")}/${t.corners.join("")}`);
      assert.ok(r.sections.edges.steps.every((k) => k === "target" || k === "break"));
      const alt = { edges: randomTrace(f, "edges", "B", rng), corners: randomTrace(f, "corners", "A", rng) };
      const ra = simulate(f, alt);
      assert.ok(ra.solved, `alt ${alt.edges.join("")}/${alt.corners.join("")}`);
      assert.ok(!ra.sections.edges.unusual && !ra.sections.corners.unusual);
    }
  });
}

test("property: a changed, dropped or swapped letter fails, first error at or before the change", () => {
  const rng = mulberry32(2024);
  const LET = "ABCDEFGHIJKLMNOPQRSTUVWX";
  let checked = 0;
  for (let n = 0; n < 1500; n++) {
    const f = toFacelets(generateState("full", rng));
    const t = trace(f);
    for (const section of ["edges", "corners"]) {
      const good = t[section];
      if (good.length < 2) continue;
      const i = Math.floor(rng() * good.length);
      const variants = [];
      let sub = good[i];
      while (sub === good[i]) sub = LET[Math.floor(rng() * 24)];
      variants.push(good.map((l, k) => (k === i ? sub : l)));      // changed
      variants.push(good.filter((_, k) => k !== i));                 // dropped
      const { pieceOf } = PIECE_TYPES[section];
      // swapping two stickers of one piece just picks the other sticker for a cycle break: valid
      if (i + 1 < good.length && pieceOf[good[i]] !== pieceOf[good[i + 1]]) { // swapped
        const s = good.slice(); [s[i], s[i + 1]] = [s[i + 1], s[i]]; variants.push(s);
      }
      for (const v of variants) {
        const r = simulate(f, { [section]: v }).sections[section];
        assert.ok(!r.solved, `${section} ${good.join("")} -> ${v.join("")}`);
        // A forced target that is changed is caught right there (or at the next letter for a
        // swap/drop). A changed cycle break may itself be a legal break, so it's caught later.
        const forced = simulate(f, { [section]: good }).sections[section].steps[i] === "target";
        if (forced) assert.ok(r.firstError.index <= i + 1, `first error ${r.firstError.index} vs change at ${i}`);
        assert.ok(r.unsolved.length > 0);
        checked++;
      }
    }
  }
  assert.ok(checked > 3000);
});

test("first error explains what the buffer held", () => {
  // Edges: UR <-> UF swapped (as in a U-perm-free fixture): trace is ["C", ...]
  const f = faceletsFromScramble("R U R' U' R' F R2 U' R' U' R U R' F'"); // T-perm: UR<->UL, UFR<->UBR
  const t = trace(f);
  assert.deepEqual(t.edges, ["D"]);
  const r = simulate(f, { edges: ["C"] }).sections.edges;
  assert.deepEqual(r.firstError, { index: 0, got: "C", held: "D", home: false });
  assert.equal(r.steps[0], "off");
  const missing = simulate(f, { edges: [] }).sections.edges;
  assert.deepEqual(missing.firstError, { index: 0, got: null, held: "D", home: false });
  assert.equal(missing.unsolvedPieces, 2);
});

test("a redundant but valid answer passes and is flagged unusual", () => {
  const f = faceletsFromScramble("R U R' U' R' F R2 U' R' U' R U R' F'");
  const r = simulate(f, { edges: ["C", "C", "D"] }).sections.edges; // swap C twice = no-op
  assert.ok(r.solved);
  assert.ok(r.unusual);
  assert.equal(r.firstError, null);
});

test("targeting the buffer piece is never a swap", () => {
  const f = faceletsFromScramble("R U R' U' R' F R2 U' R' U' R U R' F'");
  const r = simulate(f, { edges: ["M", "D"] }).sections.edges;
  assert.equal(r.steps[0], "buffer");
  assert.ok(r.solved);
  assert.ok(r.unusual);
});

test("pieceColours names the sticker's colour first", () => {
  assert.equal(pieceColours("edges", "V"), "yellow–red");
  assert.equal(pieceColours("edges", "B"), "white–red");
  assert.equal(pieceColours("corners", "A").split("–")[0], "white");
});
