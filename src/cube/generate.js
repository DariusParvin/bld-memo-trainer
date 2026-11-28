// Random valid cube states per scope, with an injectable seedable RNG. No DOM.

import { CORNERS, EDGES } from "./scheme.js";
import { solvedState, permParity } from "./state.js";

/** mulberry32: tiny seedable PRNG returning floats in [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SCOPES = ["full", "U", "E", "D"];

const inLayer = (pos, scope) =>
  scope === "full" ? true : scope === "U" ? pos[1] === 1 : scope === "D" ? pos[1] === -1 : pos[1] === 0;

/** Slot indices (into CORNERS / EDGES) that a scope scrambles. */
export function scopeSlots(scope) {
  if (!SCOPES.includes(scope)) throw new Error("unknown scope " + scope);
  return {
    corners: CORNERS.map((c, i) => (inLayer(c.pos, scope) ? i : -1)).filter((i) => i >= 0),
    edges: EDGES.map((e, i) => (inLayer(e.pos, scope) ? i : -1)).filter((i) => i >= 0),
  };
}

const randInt = (rng, n) => Math.floor(rng() * n);

function shuffleSlots(perm, slots, rng) {
  const pieces = slots.map((s) => perm[s]);
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
  }
  slots.forEach((s, k) => (perm[s] = pieces[k]));
}

function randomOrient(orient, slots, mod, rng) {
  let sum = 0;
  for (let k = 0; k < slots.length - 1; k++) {
    orient[slots[k]] = randInt(rng, mod);
    sum += orient[slots[k]];
  }
  if (slots.length) orient[slots[slots.length - 1]] = (mod - (sum % mod)) % mod;
}

/**
 * Uniformly random legal state with only the scope's pieces disturbed.
 * @param {"full"|"U"|"E"|"D"} scope
 * @param {() => number} rng  returns floats in [0,1)
 */
export function generateState(scope = "full", rng = Math.random) {
  const s = solvedState();
  const slots = scopeSlots(scope);
  shuffleSlots(s.cp, slots.corners, rng);
  shuffleSlots(s.ep, slots.edges, rng);
  if (permParity(s.cp) !== permParity(s.ep)) {
    // Compose with a fixed transposition of the two last edge slots in scope (every scope
    // has >= 4 edges). This is a bijection odd <-> even, so the result stays uniform.
    const [a, b] = slots.edges.slice(-2);
    [s.ep[a], s.ep[b]] = [s.ep[b], s.ep[a]];
  }
  randomOrient(s.co, slots.corners, 3, rng);
  randomOrient(s.eo, slots.edges, 2, rng);
  return s;
}
