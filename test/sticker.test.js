import { test } from "node:test";
import assert from "node:assert/strict";
import { stickerFaces, tile, sequence, tokenSVG, kindOf } from "../src/ui/components/sticker.js";
import { LETTERS, CORNER_POS, EDGE_POS, FACELETS, FACES, faceOfLetter } from "../src/cube/scheme.js";

const NORMAL = Object.fromEntries(FACES.map((f, i) => [f, FACELETS[i * 9 + 4].normal]));

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]].map((x) => x || 0);

test("edge tokens: secondary colour is the other sticker of the same edge", () => {
  assert.deepEqual(stickerFaces("A", "edge"), { face: "U", top: "B" });  // A-Q (UB)
  assert.deepEqual(stickerFaces("B", "edge"), { face: "U", top: "R" });  // B-M (UR)
  assert.deepEqual(stickerFaces("J", "edge"), { face: "F", top: "R" });  // J-P (FR)
  assert.deepEqual(stickerFaces("X", "edge"), { face: "D", top: "L" });  // G-X (DL)
  for (const l of LETTERS) {
    const f = stickerFaces(l, "edge");
    // the secondary sticker sits on the same piece: adjacent face, sharing the cubie position
    const me = FACELETS[EDGE_POS[l]];
    const other = Object.keys(EDGE_POS).find((m) => m !== l && FACELETS[EDGE_POS[m]].pos.join() === me.pos.join());
    assert.equal(f.top, faceOfLetter(other), l);
  }
});

test("corner tokens: two secondary colours, placed by the same spatial rule for every sticker", () => {
  // Hand-checked on a cube: A (UBL) is white with orange on top and blue on the side; B (UBR) white,
  // blue on top, red on the side; so the two white corners A and B look different.
  assert.deepEqual(stickerFaces("A", "corner"), { face: "U", top: "L", side: "B" });
  assert.deepEqual(stickerFaces("B", "corner"), { face: "U", top: "B", side: "R" });
  assert.deepEqual(stickerFaces("J", "corner"), { face: "F", top: "U", side: "R" });
  // Rule: look at the sticker with "top" up and "side" to the right; the sticker must face
  // you, i.e. side × top = the sticker's outward normal (right-handed axes x=R, y=U, z=F).
  const seen = new Set();
  for (const l of LETTERS) {
    const f = stickerFaces(l, "corner");
    assert.deepEqual(cross(NORMAL[f.side], NORMAL[f.top]), NORMAL[f.face], l);
    // ...and both are on the same piece as l
    const pos = FACELETS[CORNER_POS[l]].pos.join();
    for (const g of [f.side, f.top]) {
      assert.ok(Object.keys(CORNER_POS).some((m) => faceOfLetter(m) === g && FACELETS[CORNER_POS[m]].pos.join() === pos), l);
    }
    seen.add(`${f.face}${f.top}${f.side}`);
  }
  assert.equal(seen.size, 24, "every corner sticker has a unique look");
});

test("edge tokens are all distinct too, and kindOf maps sections", () => {
  assert.equal(new Set([...LETTERS].map((l) => Object.values(stickerFaces(l, "edge")).join())).size, 24);
  assert.equal(kindOf("edges"), "edge");
  assert.equal(kindOf("corners"), "corner");
});

test("tile renders per the colours / letters toggles", () => {
  const colours = tile("J", { kind: "corner", colours: true, letters: false });
  assert.match(colours, /class="tok corner/);
  assert.match(colours, /class="pF"/);
  assert.match(colours, /class="pU"/);
  assert.match(colours, /class="pR"/);
  assert.doesNotMatch(colours, /<text/);
  const both = tile("J", { kind: "edge", colours: true, letters: true });
  assert.match(both, /<text[^>]*>J<\/text>/);
  assert.equal((both.match(/<polygon class="p/g) || []).length, 1, "edge has one trapezoid");
  assert.equal((tokenSVG("J", "corner").match(/<polygon class="p/g) || []).length, 2, "corner has two");
  assert.equal(tile("J", { colours: false, letters: true }), `<i class="plain lg ">J</i>`);
});

test("sequence groups into pairs and tags the display mode", () => {
  const html = sequence(["A", "B", "C"], { kind: "edge", colours: true, letters: false, pairs: true });
  assert.match(html, /class="seq lg paired colours"/);
  assert.equal((html.match(/class="pair"/g) || []).length, 2);
  assert.match(sequence(["A"], { colours: false, letters: true }), /seq lg paired letters/);
  assert.match(sequence(["A"], { colours: true, letters: true, pairs: false }), /seq lg flat both/);
});
