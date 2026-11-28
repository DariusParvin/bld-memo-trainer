import { test } from "node:test";
import assert from "node:assert/strict";
import { trace } from "../src/cube/trace.js";
import { generateState, mulberry32, SCOPES } from "../src/cube/generate.js";
import { solvedFacelets, toFacelets, fromFacelets, isLegalState, isSolvedFacelets } from "../src/cube/state.js";
import { faceletsFromScramble } from "../src/cube/moves.js";
import {
  CORNER_POS, EDGE_POS, CORNERS, EDGES, CORNER_PIECE_OF, EDGE_PIECE_OF,
} from "../src/cube/scheme.js";

// Build facelets by hand: map { position letter: letter of the sticker sitting there }.
function build({ edges = {}, corners = {} } = {}) {
  const f = solvedFacelets();
  for (const [pos, home] of Object.entries(edges)) f[EDGE_POS[pos]] = EDGE_POS[home];
  for (const [pos, home] of Object.entries(corners)) f[CORNER_POS[pos]] = CORNER_POS[home];
  return f;
}
const legal = (f) => isLegalState(fromFacelets(f));

// Execute a memo: for each letter, swap the buffer piece with the target piece so the
// buffer's reference sticker lands on the target letter (corner stickers keep their
// rotational order, i.e. it's a physical piece swap).
function rotateTo(letters, first) {
  const k = letters.indexOf(first);
  return [...letters.slice(k), ...letters.slice(0, k)];
}
function execute(f, memo, { edgeBuffer = "B", cornerBuffer = "A" } = {}) {
  const g = f.slice();
  const run = (letters, posOf, pieces, pieceOf, buffer) => {
    const buf = rotateTo(pieces[pieceOf[buffer]].letters, buffer);
    for (const t of letters) {
      const tgt = rotateTo(pieces[pieceOf[t]].letters, t);
      assert.notEqual(pieceOf[t], pieceOf[buffer], "memo never targets the buffer piece");
      for (let k = 0; k < buf.length; k++) {
        const a = posOf[buf[k]], b = posOf[tgt[k]];
        [g[a], g[b]] = [g[b], g[a]];
      }
    }
  };
  run(memo.edges, EDGE_POS, EDGES, EDGE_PIECE_OF, edgeBuffer);
  run(memo.corners, CORNER_POS, CORNERS, CORNER_PIECE_OF, cornerBuffer);
  return g;
}

test("solved cube -> empty memo", () => {
  assert.deepEqual(trace(solvedFacelets()), { edges: [], corners: [], parity: false });
});

test("fixture: simple cycles (edge UR->UF->UL, corner UBL->UFR->UFL)", () => {
  // Edges, U stickers stay on U: UF piece in UR, UL piece in UF, UR piece in UL.
  // Corners: UFR piece in UBL (as by U2), UFL piece in UFR (U'), UBL piece in UFL (U').
  const f = build({
    edges: { B: "C", M: "I", C: "D", I: "E", D: "B", E: "M" },
    corners: { A: "C", R: "J", E: "M", C: "D", J: "F", M: "I", D: "A", I: "E", F: "R" },
  });
  assert.ok(legal(f));
  assert.deepEqual(trace(f), { edges: ["C", "D"], corners: ["C", "D"], parity: false });
});

test("fixture: cycle break (edge 3-cycle UB->UF->UL not touching the buffer)", () => {
  const f = build({ edges: { A: "C", Q: "I", C: "D", I: "E", D: "A", E: "Q" } });
  assert.ok(legal(f));
  // Buffer solved -> break into lowest unsolved letter A, follow A->C->D, land back on A.
  assert.deepEqual(trace(f).edges, ["A", "C", "D", "A"]);
});

test("fixture: cycle break landing on a different sticker of the start piece", () => {
  // UL piece in UR flipped, UR piece in UL; UF piece in UB, UB piece in UF flipped.
  const f = build({ edges: { B: "E", M: "D", D: "B", E: "M", A: "C", Q: "I", C: "Q", I: "A" } });
  assert.ok(legal(f));
  // Main cycle: B holds E -> write E; E holds M (buffer piece) -> closed.
  // Break: A holds C -> write A, C; C holds Q -> write Q (UB again, other sticker) -> done.
  assert.deepEqual(trace(f), { edges: ["E", "A", "C", "Q"], corners: [], parity: false });
});

test("fixture: flipped edges in place", () => {
  const f = build({ edges: { A: "Q", Q: "A", C: "I", I: "C" } });
  assert.ok(legal(f));
  assert.deepEqual(trace(f), { edges: ["A", "Q", "C", "I"], corners: [], parity: false });
});

test("fixture: twisted corners in place", () => {
  // UFR twisted clockwise (U->R->F), UFL twisted anticlockwise (U->L->F).
  const f = build({ corners: { M: "C", J: "M", C: "J", F: "D", I: "F", D: "I" } });
  assert.ok(legal(f));
  assert.deepEqual(trace(f), { edges: [], corners: ["C", "J", "D", "I"], parity: false });
});

test("fixture: buffers in place but misoriented", () => {
  // UBL (buffer) twisted, UFR twisted the other way; UR (buffer) and UF flipped.
  const f = build({
    corners: { E: "A", R: "E", A: "R", J: "C", M: "J", C: "M" },
    edges: { B: "M", M: "B", C: "I", I: "C" },
  });
  assert.ok(legal(f));
  assert.deepEqual(trace(f), { edges: ["C", "I"], corners: ["C", "M"], parity: false });
});

test("fixture: parity (T-perm)", () => {
  const f = faceletsFromScramble("R U R' U' R' F R2 U' R' U' R U R' F'");
  // Edges UR<->UL: one letter. Corners UFR<->UBR, buffer solved: break at B, B->C, land on B.
  assert.deepEqual(trace(f), { edges: ["D"], corners: ["B", "C", "B"], parity: true });
});

test("fixture: single R turn (hand-traced)", () => {
  const f = faceletsFromScramble("R");
  // Edges: B holds J -> J holds V(DR's D) -> V holds T -> T holds B -> buffer: "J V T".
  // Corners: buffer UBL untouched. Break at B: B holds J (UFR) -> J holds V (DFR)
  //   -> V holds T (DBR) -> T holds B (UBR, start piece): "B J V T B".
  const t = trace(f);
  assert.deepEqual(t.edges, ["J", "V", "T"]);
  assert.deepEqual(t.corners, ["B", "J", "V", "T", "B"]);
  assert.equal(t.parity, true);
});

test("buffers are parameters", () => {
  // With edge buffer C (UF), the T-perm's UR<->UL swap needs a cycle break.
  const f = faceletsFromScramble("R U R' U' R' F R2 U' R' U' R U R' F'");
  const t = trace(f, { edgeBuffer: "C", cornerBuffer: "C" });
  assert.deepEqual(t.edges, ["B", "D", "B"]);
  assert.deepEqual(t.corners, ["B"]);
  assert.ok(isSolvedFacelets(execute(f, t, { edgeBuffer: "C", cornerBuffer: "C" })));
});

for (const scope of SCOPES) {
  test(`property (${scope}): executing the memo solves the cube, 3000 random states`, () => {
    const rng = mulberry32(99 + SCOPES.indexOf(scope));
    for (let n = 0; n < 3000; n++) {
      const f = toFacelets(generateState(scope, rng));
      const memo = trace(f);
      const g = execute(f, memo);
      assert.ok(isSolvedFacelets(g), `seed-run ${n}: memo ${memo.edges.join("")} / ${memo.corners.join("")}`);
      assert.equal(memo.parity, memo.edges.length % 2 === 1);
      if (scope === "full" || scope === "U" || scope === "D") {
        assert.equal(memo.edges.length % 2, memo.corners.length % 2, "edge/corner counts share parity");
      }
      if (scope === "E") assert.deepEqual(memo.corners, []);
    }
  });
}

test("parity flag <=> odd edge count <=> odd corner count; typical memo lengths", () => {
  const rng = mulberry32(2024);
  let eSum = 0, cSum = 0, parities = 0;
  const N = 3000;
  for (let n = 0; n < N; n++) {
    const t = trace(toFacelets(generateState("full", rng)));
    assert.equal(t.parity, t.edges.length % 2 === 1);
    assert.equal(t.parity, t.corners.length % 2 === 1);
    eSum += t.edges.length; cSum += t.corners.length; parities += t.parity;
  }
  // Spec: roughly 10-14 edge letters and 6-9 corner letters; parity about half the time.
  assert.ok(eSum / N > 10 && eSum / N < 14, `avg edges ${eSum / N}`);
  assert.ok(cSum / N > 6 && cSum / N < 9, `avg corners ${cSum / N}`);
  assert.ok(Math.abs(parities / N - 0.5) < 0.05);
});
