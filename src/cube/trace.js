// Old Pochmann tracer on the facelet model (spec §4, §7). No DOM.

import {
  CORNER_POS, EDGE_POS, CORNERS, EDGES, CORNER_PIECE_OF, EDGE_PIECE_OF,
  FACELET_LETTER, DEFAULT_BUFFERS,
} from "./scheme.js";

/**
 * Trace one piece type.
 * @param {number[]} f facelets
 * @param {Record<string,number>} posOf letter -> facelet index
 * @param {{letters:string[]}[]} pieces
 * @param {Record<string,number>} pieceOf letter -> piece index
 * @param {string} buffer buffer reference letter
 * @returns {string[]} letters
 */
function traceType(f, posOf, pieces, pieceOf, buffer) {
  // at[l] = letter of the home position of the sticker currently at position l
  const at = {};
  for (const l of Object.keys(posOf)) at[l] = FACELET_LETTER[f[posOf[l]]];

  const bufferPiece = pieceOf[buffer];
  const isSolved = (pi) => pieces[pi].letters.every((l) => at[l] === l);
  const visited = new Set([bufferPiece]);
  const memo = [];

  // Main cycle from the buffer.
  let cur = buffer;
  for (;;) {
    const target = at[cur];
    if (pieceOf[target] === bufferPiece) break;
    memo.push(target);
    visited.add(pieceOf[target]);
    cur = target;
  }

  // Cycle breaks: lowest letter of an unsolved, unvisited, non-buffer piece.
  for (;;) {
    let start = null;
    for (const l of Object.keys(posOf).sort()) {
      const pi = pieceOf[l];
      if (!visited.has(pi) && !isSolved(pi)) { start = l; break; }
    }
    if (start === null) break;
    const startPiece = pieceOf[start];
    visited.add(startPiece);
    memo.push(start);
    cur = start;
    for (;;) {
      const target = at[cur];
      memo.push(target);
      if (pieceOf[target] === startPiece) break;
      visited.add(pieceOf[target]);
      cur = target;
    }
  }
  return memo;
}

/**
 * @param {number[]} facelets
 * @param {{edgeBuffer?:string, cornerBuffer?:string}} [opts]
 * @returns {{edges:string[], corners:string[], parity:boolean}}
 */
export function trace(facelets, opts = {}) {
  const { edgeBuffer, cornerBuffer } = { ...DEFAULT_BUFFERS, ...opts };
  const edges = traceType(facelets, EDGE_POS, EDGES, EDGE_PIECE_OF, edgeBuffer);
  const corners = traceType(facelets, CORNER_POS, CORNERS, CORNER_PIECE_OF, cornerBuffer);
  return { edges, corners, parity: edges.length % 2 === 1 };
}
