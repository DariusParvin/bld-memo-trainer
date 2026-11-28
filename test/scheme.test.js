import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LETTERS, FACE_LETTERS, CORNER_POS, EDGE_POS, CORNERS, EDGES, FACELET_KIND, FACELET_LETTER,
  FACELETS, faceOfLetter,
} from "../src/cube/scheme.js";

// Spec §4 tables, copied verbatim.
const SPEC_EDGES = "A-Q UB · B-M UR · C-I UF · D-E UL · F-L LF · J-P FR · N-T RB · H-R LB · K-U DF · O-V DR · S-W DB · G-X DL";
const SPEC_CORNERS = "A-E-R UBL · B-N-Q UBR · C-J-M UFR · D-F-I UFL · U-G-L DFL · V-K-P DFR · W-O-T DBR · X-H-S DBL";

const parse = (s) => s.split(" · ").map((x) => { const [l, name] = x.split(" "); return { letters: l.split("-"), name }; });
const sameName = (a, b) => [...a].sort().join("") === [...b].sort().join("");
const sameSet = (a, b) => [...a].sort().join("") === [...b].sort().join("");

test("faces -> letters as in spec", () => {
  assert.deepEqual(FACE_LETTERS, { U: "ABCD", L: "EFGH", F: "IJKL", R: "MNOP", B: "QRST", D: "UVWX" });
  for (const l of LETTERS) {
    assert.equal(FACELETS[CORNER_POS[l]].face, faceOfLetter(l));
    assert.equal(FACELETS[EDGE_POS[l]].face, faceOfLetter(l));
  }
});

test("every letter maps to exactly one corner sticker and one edge sticker", () => {
  const corners = new Set(Object.values(CORNER_POS));
  const edges = new Set(Object.values(EDGE_POS));
  assert.equal(corners.size, 24);
  assert.equal(edges.size, 24);
  assert.equal(FACELET_KIND.filter((k) => k === "corner").length, 24);
  assert.equal(FACELET_KIND.filter((k) => k === "edge").length, 24);
  assert.equal(FACELET_KIND.filter((k) => k === "center").length, 6);
  for (const l of LETTERS) {
    assert.equal(FACELET_KIND[CORNER_POS[l]], "corner");
    assert.equal(FACELET_KIND[EDGE_POS[l]], "edge");
    assert.equal(FACELET_LETTER[CORNER_POS[l]], l);
    assert.equal(FACELET_LETTER[EDGE_POS[l]], l);
  }
});

test("Speffz cells: corners TL TR BR BL, edges top right bottom left", () => {
  for (const [face, letters] of Object.entries(FACE_LETTERS)) {
    [0, 2, 8, 6].forEach((cell, k) => assert.equal(FACELETS[CORNER_POS[letters[k]]].cell, cell));
    [1, 5, 7, 3].forEach((cell, k) => assert.equal(FACELETS[EDGE_POS[letters[k]]].cell, cell));
  }
});

test("edge piece groupings equal the spec table", () => {
  const spec = parse(SPEC_EDGES);
  assert.equal(EDGES.length, 12);
  for (const e of spec) {
    const mine = EDGES.find((x) => sameName(x.name, e.name));
    assert.ok(mine, e.name);
    assert.ok(sameSet(mine.letters, e.letters), `${e.name}: ${mine.letters} vs ${e.letters}`);
  }
});

test("corner piece groupings equal the spec table", () => {
  const spec = parse(SPEC_CORNERS);
  assert.equal(CORNERS.length, 8);
  for (const c of spec) {
    const mine = CORNERS.find((x) => sameName(x.name, c.name));
    assert.ok(mine, c.name);
    assert.ok(sameSet(mine.letters, c.letters), `${c.name}: ${mine.letters} vs ${c.letters}`);
  }
});

test("primary sticker: U/D sticker, or F/B sticker for E-slice edges", () => {
  const prim = (pieces) => pieces.map((p) => p.letters[0]).sort().join("");
  assert.equal(prim(CORNERS), "ABCDUVWX");
  assert.equal(prim(EDGES), "ABCDJLRTUVWX");
  const eSlice = EDGES.filter((e) => e.pos[1] === 0).map((e) => e.letters[0]).sort().join("");
  assert.equal(eSlice, "JLRT");
});

test("buffers: UR edge holds B, UBL corner holds A", () => {
  assert.ok(sameSet(EDGES.find((e) => e.name === "UR").letters, ["B", "M"]));
  assert.ok(sameSet(CORNERS.find((c) => c.name === "UBL").letters, ["A", "E", "R"]));
});
