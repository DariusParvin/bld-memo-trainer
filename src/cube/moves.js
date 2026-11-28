// Facelet move engine: face turns U D L R F B with ' and 2. No DOM.
// Permutations are derived from the 3D geometry in scheme.js.

import { FACELETS } from "./scheme.js";
import { solvedFacelets } from "./state.js";

const NORMAL = { U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], R: [1, 0, 0], L: [-1, 0, 0] };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// Clockwise quarter turn seen from outside the face = -90 deg about its outward normal:
// v' = -(n x v) + n (n . v)
const rot = (n, v) => { const c = cross(n, v), d = dot(n, v); return [n[0] * d - c[0], n[1] * d - c[1], n[2] * d - c[2]]; };
const key = (p, n) => p.join(",") + "|" + n.join(",");

const INDEX = new Map(FACELETS.map((f, i) => [key(f.pos, f.normal), i]));

/** MOVE_PERMS[face] = perm where the sticker at position i moves to perm[i] (clockwise quarter turn). */
export const MOVE_PERMS = {};
for (const face of Object.keys(NORMAL)) {
  const n = NORMAL[face];
  MOVE_PERMS[face] = FACELETS.map((f, i) => (dot(f.pos, n) === 1 ? INDEX.get(key(rot(n, f.pos), rot(n, f.normal))) : i));
}

const MOVE_RE = /^([UDLRFB])(2'?|'|)$/;

/** Parse "R U2 F'" -> [{face:"R", turns:1}, {face:"U", turns:2}, {face:"F", turns:3}] */
export function parseMoves(str) {
  const tokens = str.trim().split(/\s+/).filter(Boolean);
  return tokens.map((t) => {
    const m = MOVE_RE.exec(t);
    if (!m) throw new Error(`unsupported move "${t}"`);
    return { face: m[1], turns: m[2] === "" ? 1 : m[2] === "'" ? 3 : 2 };
  });
}

export const formatMoves = (moves) =>
  moves.map(({ face, turns }) => face + (turns === 1 ? "" : turns === 2 ? "2" : "'")).join(" ");

export const invertMoves = (str) =>
  formatMoves(parseMoves(str).reverse().map(({ face, turns }) => ({ face, turns: 4 - turns })));

function applyQuarter(f, face) {
  const p = MOVE_PERMS[face];
  const g = new Array(54);
  for (let i = 0; i < 54; i++) g[p[i]] = f[i];
  return g;
}

/** Apply a move string (or parsed moves) to facelets; returns a new array. */
export function applyMoves(f, moves) {
  const list = typeof moves === "string" ? parseMoves(moves) : moves;
  let g = f.slice();
  for (const { face, turns } of list) for (let k = 0; k < turns; k++) g = applyQuarter(g, face);
  return g;
}

/** Facelets reached by applying `moves` to a solved cube. */
export const faceletsFromScramble = (moves) => applyMoves(solvedFacelets(), moves);
