// Tracing check (spec roadmap v4): execute a user's letters as Old Pochmann swaps and see
// whether the cube ends solved. There is no single right answer: any cycle break, any
// sticker choice and any order that solves the cube passes. No DOM.

import {
  CORNER_POS, EDGE_POS, CORNERS, EDGES, CORNER_PIECE_OF, EDGE_PIECE_OF,
  FACELET_LETTER, DEFAULT_BUFFERS, FACE_COLORS, faceOfLetter,
} from "./scheme.js";

export const PIECE_TYPES = {
  edges: { posOf: EDGE_POS, pieces: EDGES, pieceOf: EDGE_PIECE_OF, bufferOpt: "edgeBuffer" },
  corners: { posOf: CORNER_POS, pieces: CORNERS, pieceOf: CORNER_PIECE_OF, bufferOpt: "cornerBuffer" },
};

/** The piece's sticker letters, starting at `first` (rotational order kept). */
export function rotateTo(letters, first) {
  const k = letters.indexOf(first);
  return [...letters.slice(k), ...letters.slice(0, k)];
}

/** Letters of the piece holding sticker `letter`, starting with it, e.g. edges "V" -> ["V", "O"]. */
export const pieceLetters = (section, letter) => {
  const T = PIECE_TYPES[section];
  return rotateTo(T.pieces[T.pieceOf[letter]].letters, letter);
};

/** Colour names of the piece whose sticker is `letter`, that sticker first: "yellow–red". */
export const pieceColours = (section, letter) =>
  pieceLetters(section, letter).map((l) => FACE_COLORS[faceOfLetter(l)]).join("–");

/**
 * One letter = swap the buffer piece with the target's piece so that the buffer's reference
 * sticker lands on the target sticker (a physical piece swap: rotational order is kept).
 * Mutates g.
 */
export function swapToBuffer(g, section, buffer, target) {
  const { posOf } = PIECE_TYPES[section];
  const buf = pieceLetters(section, buffer);
  const tgt = pieceLetters(section, target);
  for (let k = 0; k < buf.length; k++) {
    const a = posOf[buf[k]], b = posOf[tgt[k]];
    [g[a], g[b]] = [g[b], g[a]];
  }
}

/**
 * Run one piece type's letters on g (mutated).
 * Each step is classified against the strict Old Pochmann rule:
 *   "target"  the letter is where the buffer's sticker belongs (continuing the cycle)
 *   "break"   the buffer holds its own piece and the letter starts a new cycle at an unsolved piece
 *   "off"     not the buffer's target (the cycle was left early or a wrong letter)
 *   "solved"  a cycle break into a piece that is already solved
 *   "buffer"  the letter is on the buffer piece itself (no swap is possible; skipped)
 * @returns {{solved:boolean, steps:string[], firstError:object|null, unsolved:number[], unsolvedPieces:number}}
 *   firstError (only when not solved): { index, got: letter|null (null = ran out of letters),
 *   held: letter the buffer's sticker belongs on, home: buffer holds its own piece }
 *   unsolved: facelet indices of the pieces left unsolved (buffer included).
 */
function runSection(g, section, letters, buffer) {
  const { posOf, pieces, pieceOf } = PIECE_TYPES[section];
  const bufPiece = pieceOf[buffer];
  const isSolved = (pi) => pieces[pi].letters.every((l) => g[posOf[l]] === posOf[l]);
  const held = () => FACELET_LETTER[g[posOf[buffer]]];

  const steps = [];
  let firstError = null;
  letters.forEach((t, index) => {
    const h = held();
    const home = pieceOf[h] === bufPiece;
    let kind;
    if (pieceOf[t] === bufPiece) kind = "buffer";
    else if (!home) kind = t === h ? "target" : "off";
    else kind = isSolved(pieceOf[t]) ? "solved" : "break";
    steps.push(kind);
    if (!firstError && kind !== "target" && kind !== "break") firstError = { index, got: t, held: h, home };
    if (kind !== "buffer") swapToBuffer(g, section, buffer, t);
  });

  const left = pieces.map((_, pi) => pi).filter((pi) => !isSolved(pi));
  const solved = left.length === 0;
  if (!solved && !firstError) {
    const h = held();
    firstError = { index: letters.length, got: null, held: h, home: pieceOf[h] === bufPiece };
  }
  return {
    solved,
    steps,
    firstError: solved ? null : firstError,
    // valid, but some letter didn't follow the strict rule (e.g. a redundant swap)
    unusual: solved && steps.some((k) => k !== "target" && k !== "break"),
    unsolved: left.flatMap((pi) => pieces[pi].letters.map((l) => posOf[l])),
    unsolvedPieces: left.length,
  };
}

/**
 * Check a user's letters against a scrambled cube.
 * @param {number[]} facelets scrambled state (facelet model)
 * @param {{edges?:string[], corners?:string[]}} letters only the sections given are checked
 * @param {{edgeBuffer?:string, cornerBuffer?:string}} [opts]
 * @returns {{solved:boolean, sections:Record<string, ReturnType<typeof runSection>>, after:number[]}}
 *   after = facelets once all the letters were executed.
 */
export function simulate(facelets, letters, opts = {}) {
  const buffers = { ...DEFAULT_BUFFERS, ...opts };
  const g = facelets.slice();
  const sections = {};
  for (const section of ["edges", "corners"]) {
    if (!letters[section]) continue;
    sections[section] = runSection(g, section, letters[section], buffers[PIECE_TYPES[section].bufferOpt]);
  }
  return { solved: Object.values(sections).every((s) => s.solved), sections, after: g };
}

/**
 * If the letters don't solve from the usual buffer sticker but would from another sticker of
 * the buffer piece (e.g. corners traced from E, the buffer's left face, instead of A on top),
 * return that sticker's letter, else null.
 * @param {number[]} facelets
 * @param {"edges"|"corners"} section
 * @param {string[]} letters
 */
export function otherBufferSticker(facelets, section, letters, opts = {}) {
  const opt = PIECE_TYPES[section].bufferOpt;
  const usual = { ...DEFAULT_BUFFERS, ...opts }[opt];
  if (simulate(facelets, { [section]: letters }, { [opt]: usual }).solved) return null;
  for (const b of pieceLetters(section, usual).slice(1)) {
    if (simulate(facelets, { [section]: letters }, { [opt]: b }).solved) return b;
  }
  return null;
}
