import { test } from "node:test";
import assert from "node:assert/strict";
import { applyMoves, parseMoves, invertMoves, faceletsFromScramble } from "../src/cube/moves.js";
import { solvedFacelets, isSolvedFacelets, fromFacelets, toFacelets, isLegalState } from "../src/cube/state.js";
import { CORNER_POS, EDGE_POS, EDGES, FACELET_LETTER } from "../src/cube/scheme.js";
import { mulberry32 } from "../src/cube/generate.js";

const FACES = ["U", "D", "L", "R", "F", "B"];
const at = (f, posOf, l) => FACELET_LETTER[f[posOf[l]]];

test("each move has order 4 and is not the identity", () => {
  for (const m of FACES) {
    const s = solvedFacelets();
    let f = s;
    for (let k = 1; k <= 3; k++) {
      f = applyMoves(f, m);
      assert.ok(!isSolvedFacelets(f), `${m}^${k} != id`);
    }
    assert.ok(isSolvedFacelets(applyMoves(f, m)), `${m}^4 = id`);
  }
});

test("X X' = identity, X2 X2 = identity, X2 = X X", () => {
  for (const m of FACES) {
    assert.ok(isSolvedFacelets(applyMoves(solvedFacelets(), `${m} ${m}'`)));
    assert.ok(isSolvedFacelets(applyMoves(solvedFacelets(), `${m}' ${m}`)));
    assert.ok(isSolvedFacelets(applyMoves(solvedFacelets(), `${m}2 ${m}2`)));
    assert.deepEqual(applyMoves(solvedFacelets(), `${m}2`), applyMoves(solvedFacelets(), `${m} ${m}`));
  }
});

test("centres never move", () => {
  const f = faceletsFromScramble("R U F' L2 B D' R2 U' F B2");
  for (let face = 0; face < 6; face++) assert.equal(f[face * 9 + 4], face * 9 + 4);
});

test("(R U R' U') x6 = identity", () => {
  assert.ok(isSolvedFacelets(faceletsFromScramble("R U R' U' ".repeat(6))));
  assert.ok(!isSolvedFacelets(faceletsFromScramble("R U R' U' ".repeat(3))));
});

test("R turns the F face's right column up onto U", () => {
  const f = faceletsFromScramble("R");
  assert.equal(at(f, CORNER_POS, "B"), "J"); // UFR's F sticker -> UBR's U position
  assert.equal(at(f, CORNER_POS, "C"), "K"); // DFR's F sticker -> UFR's U position
  assert.equal(at(f, EDGE_POS, "B"), "J");   // FR's F sticker -> UR's U position
  assert.equal(at(f, CORNER_POS, "A"), "A"); // UBL untouched
});

test("T-perm swaps exactly UL/UR edges and UFR/UBR corners", () => {
  const s = fromFacelets(faceletsFromScramble("R U R' U' R' F R2 U' R' U' R U R' F'"));
  assert.deepEqual(s.cp, [3, 1, 2, 0, 4, 5, 6, 7]);
  assert.deepEqual(s.co, [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(s.ep, [2, 1, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(s.eo, new Array(12).fill(0));
});

test("superflip flips every edge in place and leaves corners solved", () => {
  const f = faceletsFromScramble("U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2");
  const s = fromFacelets(f);
  assert.deepEqual(s.cp, [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(s.co, new Array(8).fill(0));
  assert.deepEqual(s.ep, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(s.eo, new Array(12).fill(1));
  for (const e of EDGES) assert.equal(at(f, EDGE_POS, e.letters[0]), e.letters[1]);
});

test("random move sequences give legal piece states; inverse undoes them", () => {
  const rng = mulberry32(7);
  const toks = ["", "'", "2"];
  for (let n = 0; n < 300; n++) {
    const seq = Array.from({ length: 25 }, () => FACES[Math.floor(rng() * 6)] + toks[Math.floor(rng() * 3)]).join(" ");
    const f = faceletsFromScramble(seq);
    const s = fromFacelets(f);
    assert.ok(isLegalState(s));
    assert.deepEqual(toFacelets(s), f);
    assert.ok(isSolvedFacelets(applyMoves(f, invertMoves(seq))));
  }
});

test("parseMoves accepts ', 2 and 2' and rejects others", () => {
  assert.deepEqual(parseMoves(" R  U' F2 B2' "), [
    { face: "R", turns: 1 }, { face: "U", turns: 3 }, { face: "F", turns: 2 }, { face: "B", turns: 2 },
  ]);
  assert.throws(() => parseMoves("Rw"));
  assert.throws(() => parseMoves("x"));
  assert.throws(() => parseMoves("M"));
  assert.equal(invertMoves("R U2 F'"), "F U2 R'");
});
