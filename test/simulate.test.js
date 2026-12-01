import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate, swapToBuffer, pieceColours, PIECE_TYPES, otherBufferSticker } from "../src/cube/simulate.js";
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

// ---- corners, checked against a real cube (regression: "I wrote I, it wanted D") ----
// Hand-reasoned on a physical cube (white U, green F), buffer UBL (A):
//   U  : the UFL corner moves to UBL with its white sticker on top    -> first target D
//   L' : the UFL corner moves to UBL with its green sticker on top    -> first target I
// D and I are the same piece, so the check must tell them apart by the sticker on top.
test("corners: the first target is the sticker on top of the buffer (D vs I)", () => {
  const up = faceletsFromScramble("U");
  assert.deepEqual(trace(up).corners, ["D", "C", "B"]);
  assert.ok(simulate(up, { corners: ["D", "C", "B"] }).solved);
  const wrong = simulate(up, { corners: ["I", "C", "B"] }).sections.corners;
  assert.equal(wrong.solved, false);
  assert.deepEqual(wrong.firstError, { index: 0, got: "I", held: "D", home: false });

  const lp = faceletsFromScramble("L'");
  assert.deepEqual(trace(lp).corners, ["I", "U", "S"]);
  assert.ok(simulate(lp, { corners: ["I", "U", "S"] }).solved);
  const wrong2 = simulate(lp, { corners: ["D", "U", "S"] }).sections.corners;
  assert.equal(wrong2.solved, false);
  assert.deepEqual(wrong2.firstError, { index: 0, got: "D", held: "I", home: false });
});

test("corners: a cycle break may start on any sticker of an unsolved corner", () => {
  // U2: UBL<->UFR and UBR<->UFL swap, white side up. The buffer cycle is just C; UBR/UFL are a
  // separate 2-cycle: break into either piece on any sticker, then close on that same sticker.
  const f = faceletsFromScramble("U2");
  assert.deepEqual(trace(f).corners, ["C", "B", "D", "B"]);
  for (const ans of ["CBDB", "CDBD", "CQIQ", "CIQI", "CNFN", "CFNF"]) assert.ok(simulate(f, { corners: [...ans] }).solved, ans);
  // missing the closing letter, closing on another sticker (twists it), wrong partner sticker
  for (const ans of ["CBD", "CBDQ", "CINI"]) assert.equal(simulate(f, { corners: [...ans] }).solved, false, ans);
});

test("corners: a colour-only tracer agrees with the check on every first target", () => {
  // Independent of the letter tables: read the colours at the buffer slot, find the home
  // corner with those colours, and take its sticker on the face whose colour is on top.
  const SLOTS = [["U0", "L0", "B2"], ["U2", "B0", "R2"], ["U8", "R0", "F2"], ["U6", "F0", "L2"],
    ["D0", "L8", "F6"], ["D2", "F8", "R6"], ["D8", "R8", "B6"], ["D6", "B8", "L6"]];
  const FACES = "ULFRBD";
  const idx = (s) => FACES.indexOf(s[0]) * 9 + Number(s[1]);
  const letter = (s) => "ABCDEFGHIJKLMNOPQRSTUVWX"[FACES.indexOf(s[0]) * 4 + [0, 2, 8, 6].indexOf(Number(s[1]))];
  const colour = (f, s) => FACES[Math.floor(f[idx(s)] / 9)];
  const rng = mulberry32(2024);
  for (let n = 0; n < 500; n++) {
    const f = toFacelets(generateState("full", rng));
    const top = SLOTS[0].map((s) => colour(f, s));
    const home = SLOTS.find((slot) => slot.every((s) => top.includes(s[0])));
    if (home === SLOTS[0]) continue; // buffer piece at home: any cycle break
    const want = letter(home.find((s) => s[0] === top[0]));
    const other = home.map(letter).find((l) => l !== want);
    assert.equal(trace(f).corners[0], want);
    const r = simulate(f, { corners: [other] }).sections.corners;
    assert.deepEqual([r.firstError.index, r.firstError.held], [0, want]);
  }
});

// Regression from a real session: the user traced corners from the buffer's left sticker (E).
test("corners: letters traced from the wrong buffer sticker fail, and the sticker is named", () => {
  const f = faceletsFromScramble("B L2 B2 R2 F' R2 B U2 B' R2 D2 F' R' B R2 F' R U'");
  assert.deepEqual(trace(f).corners, ["B", "I", "C", "M"]); // white on top of the buffer -> B
  const r = simulate(f, { corners: [..."QFJC"] }).sections.corners;
  assert.equal(r.solved, false);
  assert.deepEqual(r.firstError, { index: 0, got: "Q", held: "B", home: false });
  assert.ok(simulate(f, { corners: [..."QFJC"] }, { cornerBuffer: "E" }).solved);
  assert.equal(otherBufferSticker(f, "corners", [..."QFJC"]), "E");
  assert.equal(otherBufferSticker(f, "corners", [..."BICM"]), null); // valid as is
  assert.equal(otherBufferSticker(f, "corners", [..."BIC"]), null);  // wrong from every sticker
});
