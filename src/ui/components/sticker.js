// Sticker tiles (mockup B) and letter sequences, as HTML strings.
import { faceOfLetter } from "../../cube/scheme.js";

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * One letter as a tile in its face colour (or plain text in Letters presentation).
 * @param {string} letter A–X
 * @param {{presentation?:string, size?:"lg"|"sm", cls?:string}} [o]
 */
export function tile(letter, { presentation = "stickers", size = "lg", cls = "" } = {}) {
  const kind = presentation === "letters" ? "plain" : `stick f${faceOfLetter(letter)}`;
  return `<i class="${kind} ${size} ${cls}">${esc(letter)}</i>`;
}

/**
 * A letter sequence, grouped into pairs when `pairs` is on.
 * @param {string[]} letters
 * @param {{presentation?:string, size?:string, pairs?:boolean, classOf?:(i:number)=>string, tail?:string}} [o]
 *   classOf(i) adds classes to letter i (e.g. "wrong"); tail = extra HTML appended (e.g. the cursor).
 */
export function sequence(letters, { presentation = "stickers", size = "lg", pairs = true, classOf = () => "", tail = "" } = {}) {
  const tiles = letters.map((l, i) => tile(l, { presentation, size, cls: classOf(i) }));
  if (tail) tiles.push(tail);
  const groups = [];
  const step = pairs ? 2 : 1;
  for (let i = 0; i < tiles.length; i += step) groups.push(tiles.slice(i, i + step).join(""));
  const cls = `seq ${size} ${pairs ? "paired" : "flat"} ${presentation}`;
  return `<div class="${cls}">${groups.map((g) => `<span class="pair">${g}</span>`).join("")}</div>`;
}

/** Dashed empty tile (recall cursor). */
export const emptyTile = (size = "sm", cls = "") => `<i class="stick empty ${size} ${cls}"></i>`;
