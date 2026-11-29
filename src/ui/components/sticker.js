// Memo items as HTML strings: colour tokens, plain letters, and letter sequences.
// Pure string building (no DOM access), so the colour logic is testable under Node.
//
// A colour token shows one sticker as if looking at its piece from slightly above-right:
// the sticker itself is the big front square in its PRIMARY colour (its face colour); the
// piece's other sticker(s) are SECONDARY colours drawn as trapezoids attached to it.
//   edge:   one trapezoid along the top (the edge's other sticker).
//   corner: one along the top and one along the right side. Rotate the view so the sticker
//           sits at the top-right of its face: the neighbour above goes on top, the one to
//           the right goes on the side. In the engine's corner sticker order (which has the same
//           handedness for every corner) that is: side = next sticker, top = the one after.
import { CORNERS, EDGES, CORNER_PIECE_OF, EDGE_PIECE_OF, faceOfLetter } from "../../cube/scheme.js";

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * Faces (U L F R B D) of a sticker and of its piece's other stickers.
 * @param {string} letter A–X
 * @param {"edge"|"corner"} kind  the same letter is a different sticker for edges and corners
 * @returns {{face:string, top:string, side?:string}}
 */
export function stickerFaces(letter, kind) {
  const face = faceOfLetter(letter);
  if (kind === "edge") {
    const other = EDGES[EDGE_PIECE_OF[letter]].letters.find((l) => l !== letter);
    return { face, top: faceOfLetter(other) };
  }
  const ls = CORNERS[CORNER_PIECE_OF[letter]].letters;
  const k = ls.indexOf(letter);
  return { face, side: faceOfLetter(ls[(k + 1) % 3]), top: faceOfLetter(ls[(k + 2) % 3]) };
}

/** Section key -> piece kind. */
export const kindOf = (section) => (section === "corners" ? "corner" : "edge");

/** Display flags from settings. */
export const displayOf = (settings) => ({ colours: settings.colours !== false, letters: !!settings.letters });

// ---- token geometry (SVG units; the front sticker face is 100 wide) ----------------------
const D = 30;   // depth of the secondary trapezoids
const GAP = 4.5;  // plastic visible between stickers
const n = (x) => Math.round(x * 10) / 10;

/** Inset a convex polygon by distance t (each edge moved inwards, consecutive edges intersected). */
function inset(pts, t) {
  let area = 0;
  pts.forEach(([x0, y0], i) => { const [x1, y1] = pts[(i + 1) % pts.length]; area += x0 * y1 - x1 * y0; });
  const sgn = Math.sign(area);
  const lines = pts.map(([x0, y0], i) => {
    const [x1, y1] = pts[(i + 1) % pts.length];
    const len = Math.hypot(x1 - x0, y1 - y0), dx = (x1 - x0) / len, dy = (y1 - y0) / len;
    const nx = -dy * sgn, ny = dx * sgn; // inward normal
    return { px: x0 + nx * t, py: y0 + ny * t, dx, dy };
  });
  return lines.map((b, i) => {
    const a = lines[(i - 1 + lines.length) % lines.length];
    const cross = a.dx * b.dy - a.dy * b.dx;
    const s = ((b.px - a.px) * b.dy - (b.py - a.py) * b.dx) / cross;
    return [a.px + a.dx * s, a.py + a.dy * s];
  });
}
const poly = (pts) => pts.map(([x, y]) => `${n(x)},${n(y)}`).join(" ");

// Corner: the piece seen from above-right in perspective (the far face is the front face
// shrunk towards a vanishing point up and to the right), so both side faces are trapezoids.
const CORNER = {
  w: 100 + D, h: 100 + D,
  body: [[0, D], [2 * D, 0], [100 + D, 0], [100 + D, 100 - D], [100, 100 + D], [0, 100 + D]],
  top: [[0, D], [100, D], [100 + D, 0], [2 * D, 0]],
  side: [[100, D], [100 + D, 0], [100 + D, 100 - D], [100, 100 + D]],
};
// Edge: seen from straight above the front, so the top face is a symmetric trapezoid.
const EDGE = {
  w: 100, h: 100 + D,
  body: [[0, D], [D / 2, 0], [100 - D / 2, 0], [100, D], [100, 100 + D], [0, 100 + D]],
  top: [[0, D], [100, D], [100 - D / 2, 0], [D / 2, 0]],
};
const SHAPES = {};
for (const [kind, g] of [["corner", CORNER], ["edge", EDGE]]) {
  SHAPES[kind] = {
    viewBox: `0 0 ${g.w} ${g.h}`,
    body: poly(inset(g.body, 1.5)),
    top: poly(inset(g.top, GAP)),
    side: g.side ? poly(inset(g.side, GAP)) : null,
  };
}

/** SVG colour token for one sticker (optionally with its letter on the front face). */
export function tokenSVG(letter, kind, { showLetter = false } = {}) {
  const f = stickerFaces(letter, kind);
  const sh = SHAPES[kind];
  const front = `<rect class="p${f.face}" x="${GAP}" y="${D + GAP}" width="${100 - 2 * GAP}" height="${100 - 2 * GAP}" rx="9"/>`;
  const side = sh.side ? `<polygon class="p${f.side}" points="${sh.side}"/>` : "";
  const text = showLetter
    ? `<text class="l${f.face}" x="50" y="${D + 52}" text-anchor="middle" dominant-baseline="central">${esc(letter)}</text>`
    : "";
  return `<svg viewBox="${sh.viewBox}" aria-hidden="true" focusable="false">` +
    `<polygon class="body" points="${sh.body}"/><polygon class="p${f.top}" points="${sh.top}"/>${side}${front}${text}</svg>`;
}

/**
 * One memo item.
 * @param {string} letter A–X
 * @param {{kind?:"edge"|"corner", colours?:boolean, letters?:boolean, size?:"xl"|"lg"|"sm", cls?:string}} [o]
 *   colours: draw a colour token; letters: show the letter (on the token, or plain when colours is off).
 */
export function tile(letter, { kind = "edge", colours = true, letters = false, size = "lg", cls = "" } = {}) {
  if (!colours) return `<i class="plain ${size} ${cls}">${esc(letter)}</i>`;
  return `<i class="tok ${kind} ${size} ${cls}" data-l="${esc(letter)}">${tokenSVG(letter, kind, { showLetter: letters })}</i>`;
}

/**
 * A letter sequence, grouped into pairs when `pairs` is on.
 * @param {string[]} letters
 * @param {{kind?:string, colours?:boolean, letters?:boolean, size?:string, pairs?:boolean,
 *          classOf?:(i:number)=>string, tail?:string}} [o]
 *   classOf(i) adds classes to letter i (e.g. "wrong"); tail = extra HTML appended (e.g. the cursor).
 */
export function sequence(seq, { kind = "edge", colours = true, letters = false, size = "lg", pairs = true, classOf = () => "", tail = "" } = {}) {
  const tiles = seq.map((l, i) => tile(l, { kind, colours, letters, size, cls: classOf(i) }));
  if (tail) tiles.push(tail);
  const groups = [];
  const step = pairs ? 2 : 1;
  for (let i = 0; i < tiles.length; i += step) groups.push(tiles.slice(i, i + step).join(""));
  const mode = colours ? (letters ? "both" : "colours") : "letters";
  const cls = `seq ${size} ${pairs ? "paired" : "flat"} ${mode}`;
  return `<div class="${cls}">${groups.map((g) => `<span class="pair">${g}</span>`).join("")}</div>`;
}

/** Dashed empty tile (recall cursor). */
export const emptyTile = (size = "sm", cls = "") => `<i class="stick empty ${size} ${cls}"></i>`;
