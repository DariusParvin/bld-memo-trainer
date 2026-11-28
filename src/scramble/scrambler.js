// Piece state -> face-turn scramble string, via cubing.js (solve the state, invert).
// The only module that touches cubing.js; swap it out here if needed.
//
// API confirmed in the M2 spike (cubing@0.66.1, see spec section 7):
//   cube3x3x3.kpuzzle()                       from cubing/puzzles
//   KPattern                                  from cubing/kpuzzle
//   experimentalSolve3x3x3IgnoringCenters(p)  from cubing/search (runs in a module worker;
//                                             cross-origin CDN workers use a blob trampoline)
// Browser CDN: cdn.cubing.net/v0 (the official browser build). Not usable: the raw npm
// build on jsDelivr (bare import specifiers), jsDelivr +esm and esm.sh (worker never starts).
// We do NOT use randomScrambleForEvent("333bf"): it adds random whole-cube orientation.

import { FACELETS } from "../cube/scheme.js";
import { toFacelets, solvedFacelets, solvedState } from "../cube/state.js";
import { applyMoves, invertMoves, parseMoves } from "../cube/moves.js";

/** Version the Node tests pin (devDependency). The CDN floats within v0. */
export const CUBING_TESTED_VERSION = "0.66.1";
export const cubingCdnUrl = (module) => `https://cdn.cubing.net/v0/js/cubing/${module}`;

/**
 * Turn the three cubing.js modules into what the scrambler needs.
 * Exported so tests (Node) can pass the npm package's modules instead of the CDN's.
 */
export async function fromCubingModules(puzzles, kpuzzleMod, search) {
  return {
    kpuzzle: await puzzles.cube3x3x3.kpuzzle(),
    KPattern: kpuzzleMod.KPattern,
    solve: search.experimentalSolve3x3x3IgnoringCenters,
  };
}

/** Default loader: cubing.js ES modules from the CDN (browser). */
export async function cdnLoader(urlFor = cubingCdnUrl) {
  const mods = await Promise.all(["puzzles", "kpuzzle", "search"].map((m) => import(urlFor(m))));
  return fromCubingModules(...mods);
}

// ---- piece state -> cubing.js KPattern data --------------------------------
// cubing.js orbits: slot order below; pieces[slot] = piece in that slot;
// orientation[slot] = index (in the piece's name order) of the piece sticker that
// lies on the slot's first-named face. (Verified against cubing.js, test/scramble.test.js.)
const CUBING_EDGES = ["UF", "UR", "UB", "UL", "DF", "DR", "DB", "DL", "FR", "FL", "BR", "BL"];
const CUBING_CORNERS = ["UFR", "URB", "UBL", "ULF", "DRF", "DFL", "DLB", "DBR"];
const NORMAL = { U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], R: [1, 0, 0], L: [-1, 0, 0] };

function faceletOf(name, k) {
  const pos = [0, 0, 0];
  for (const c of name) for (let i = 0; i < 3; i++) pos[i] += NORMAL[c][i];
  const n = NORMAL[name[k]];
  return FACELETS.findIndex((f) => f.pos.join() === pos.join() && f.normal.join() === n.join());
}
const tables = (names) => names.map((name) => [...name].map((_, k) => faceletOf(name, k)));
const EDGE_TABLE = tables(CUBING_EDGES);
const CORNER_TABLE = tables(CUBING_CORNERS);

function orbitFromFacelets(f, table) {
  const pieces = [], orientation = [];
  for (const slot of table) {
    const sticker = f[slot[0]];
    const p = table.findIndex((piece) => piece.includes(sticker));
    if (p < 0) throw new Error("invalid facelets");
    pieces.push(p);
    orientation.push(table[p].indexOf(sticker));
  }
  return { pieces, orientation };
}

/** KPattern data (cubing.js 3x3x3) for our piece state. */
export function toPatternData(state) {
  const f = toFacelets(state);
  return {
    EDGES: orbitFromFacelets(f, EDGE_TABLE),
    CORNERS: orbitFromFacelets(f, CORNER_TABLE),
    CENTERS: { pieces: [0, 1, 2, 3, 4, 5], orientation: [0, 0, 0, 0, 0, 0] },
  };
}

/** True iff applying `scramble` to a solved cube gives exactly `state` (our own move engine). */
export function verifyScramble(state, scramble) {
  try {
    parseMoves(scramble);
  } catch {
    return false;
  }
  const got = applyMoves(solvedFacelets(), scramble), want = toFacelets(state);
  return got.every((v, i) => v === want[i]);
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`scramble timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const stateKey = (s) => [s.cp, s.co, s.ep, s.eo].map((a) => a.join(",")).join("|");

/**
 * Create a scrambler. `load` resolves to { kpuzzle, KPattern, solve } (defaults to the CDN
 * build; tests inject the npm package). Results are cached per state, so call
 * `prefetch(nextState)` as soon as the next drill's state is generated and
 * `scramble(nextState)` later returns the already-running/finished promise.
 * A solve slower than `timeoutMs` rejects (e.g. the worker failed to start), so the
 * caller can show the memo without a scramble. Failed results are not cached.
 */
export function createScrambler({ load = cdnLoader, cacheSize = 8, timeoutMs = 30000 } = {}) {
  let lib = null;
  const cache = new Map(); // stateKey -> Promise<string>

  const ready = () => (lib ??= load().catch((e) => { lib = null; throw e; }));

  async function compute(state) {
    const { kpuzzle, KPattern, solve } = await ready();
    const pattern = new KPattern(kpuzzle, toPatternData(state));
    const solution = (await solve(pattern)).toString();
    const scramble = invertMoves(solution);
    if (!verifyScramble(state, scramble)) throw new Error(`scramble verification failed: ${scramble}`);
    return scramble;
  }

  /** @returns {Promise<string>} face-turn-only scramble (e.g. "R U2 F' ..."); "" for solved. */
  function scramble(state) {
    const key = stateKey(state);
    let p = cache.get(key);
    if (!p) {
      p = withTimeout(compute(state), timeoutMs);
      p.catch(() => cache.delete(key));
      cache.set(key, p);
      while (cache.size > cacheSize) cache.delete(cache.keys().next().value);
    }
    return p;
  }

  return {
    scramble,
    /** Start computing in the background; errors are swallowed (scramble() will retry). */
    prefetch(state) { scramble(state).catch(() => {}); },
    /** Load cubing.js and start its worker early (e.g. at app start) by solving a solved cube. */
    warmUp() { return scramble(solvedState()).then(() => undefined); },
  };
}
