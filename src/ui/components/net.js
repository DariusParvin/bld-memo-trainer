// Cube net (U above F; L F R B in a row; D below F) with mistake stickers highlighted.
import { EDGE_POS, CORNER_POS, FACES } from "../../cube/scheme.js";

const LAYOUT = [null, "U", null, null, "L", "F", "R", "B", null, "D", null, null];

/**
 * Facelet indices to highlight, from scored sections.
 * hit  = expected stickers you got wrong or missed; warm = stickers you typed by mistake.
 * @param {Record<string, {ops:object[]}>} sections  scoreAttempt(...).sections
 */
export function mistakeFacelets(sections) {
  const hit = new Set(), warm = new Set();
  for (const [key, sec] of Object.entries(sections)) {
    const pos = key === "edges" ? EDGE_POS : CORNER_POS;
    for (const op of sec.ops) {
      if (op.type === "match") continue;
      for (const l of op.exp ?? "") hit.add(pos[l]);
      if (op.type !== "swap") for (const l of op.got ?? "") warm.add(pos[l]);
    }
  }
  for (const i of hit) warm.delete(i);
  return { hit, warm };
}

/**
 * Mistake net (grey, hit/warm stickers red), or with `colours` (54 face letters) the cube's
 * real colours, `hit` then outlining stickers and dimming the rest.
 */
export function netHTML({ hit = new Set(), warm = new Set(), colours = null } = {}) {
  const faces = LAYOUT.map((f) => {
    if (!f) return `<div class="nface blank"></div>`;
    const base = FACES.indexOf(f) * 9;
    const cells = Array.from({ length: 9 }, (_, c) => {
      const i = base + c;
      const cls = colours
        ? `f${colours[i]}${hit.has(i) ? " hl" : ""}`
        : c === 4 ? "c" : hit.has(i) ? "hit" : warm.has(i) ? "warm" : "";
      return `<i class="${cls}"></i>`;
    }).join("");
    return `<div class="nface" data-face="${f}">${cells}</div>`;
  }).join("");
  const cls = colours ? `net colour${hit.size ? " marked" : ""}` : "net";
  return `<div class="${cls}" aria-hidden="true">${faces}</div>`;
}
