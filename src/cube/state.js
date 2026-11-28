// Piece model <-> facelet model. No DOM.
//
// Piece state: { cp:[8], co:[8], ep:[12], eo:[12] }
//   cp[i] = which corner piece sits in corner slot i (indices into CORNERS)
//   co[i] = its twist: the piece's primary sticker lies on slot sticker co[i]
//   ep/eo likewise for EDGES (eo 0/1).
//
// Facelet state: array of 54 where f[p] = home facelet index of the sticker
// currently at position p. Solved = identity. Centres never move.

import { CORNERS, EDGES, FACES } from "./scheme.js";

export const solvedState = () => ({
  cp: [0, 1, 2, 3, 4, 5, 6, 7],
  co: [0, 0, 0, 0, 0, 0, 0, 0],
  ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
});

export const solvedFacelets = () => Array.from({ length: 54 }, (_, i) => i);

export function toFacelets(state) {
  const f = solvedFacelets();
  for (let i = 0; i < 8; i++) {
    const slot = CORNERS[i].facelets, piece = CORNERS[state.cp[i]].facelets;
    for (let k = 0; k < 3; k++) f[slot[(k + state.co[i]) % 3]] = piece[k];
  }
  for (let i = 0; i < 12; i++) {
    const slot = EDGES[i].facelets, piece = EDGES[state.ep[i]].facelets;
    for (let k = 0; k < 2; k++) f[slot[(k + state.eo[i]) % 2]] = piece[k];
  }
  return f;
}

/** Inverse of toFacelets. Throws if the facelets don't form valid pieces. */
export function fromFacelets(f) {
  const s = { cp: [], co: [], ep: [], eo: [] };
  const read = (slots, pieces, n, pArr, oArr) => {
    for (let i = 0; i < slots.length; i++) {
      const at = slots[i].facelets.map((p) => f[p]);
      const pi = pieces.findIndex((pc) => pc.facelets.includes(at[0]));
      if (pi < 0) throw new Error("invalid facelets at slot " + slots[i].name);
      const o = at.indexOf(pieces[pi].facelets[0]);
      for (let k = 0; k < n; k++) {
        if (at[(k + o) % n] !== pieces[pi].facelets[k]) throw new Error("invalid facelets at slot " + slots[i].name);
      }
      pArr.push(pi); oArr.push(o);
    }
  };
  read(CORNERS, CORNERS, 3, s.cp, s.co);
  read(EDGES, EDGES, 2, s.ep, s.eo);
  return s;
}

export const isSolvedFacelets = (f) => f.every((v, i) => v === i);

/** Face letter (U L F R B D) shown at each position — i.e. the sticker colour. */
export const faceletColors = (f) => f.map((home) => FACES[Math.floor(home / 9)]);

export const permParity = (p) => {
  let parity = 0;
  const seen = new Array(p.length).fill(false);
  for (let i = 0; i < p.length; i++) {
    if (seen[i]) continue;
    let len = 0;
    for (let j = i; !seen[j]; j = p[j]) { seen[j] = true; len++; }
    parity ^= (len - 1) & 1;
  }
  return parity;
};

/** True iff the piece state is reachable by face turns. */
export function isLegalState(s) {
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  return sum(s.co) % 3 === 0 && sum(s.eo) % 2 === 0 && permParity(s.cp) === permParity(s.ep);
}
