// Speffz lettering, cube geometry and piece <-> letter tables.
// Pure data + helpers, no DOM.
//
// Facelet indexing: face order U L F R B D, 9 stickers per face, row-major as
// the face is viewed in the standard net (white U top, green F front):
//   U seen from above with B at the top; L F R B seen from outside with U at
//   the top; D seen from below with F at the top.
// Facelet index = faceIndex * 9 + row * 3 + col. Index 4 of each face is the centre.
//
// Speffz: four letters per face, clockwise from top-left.
//   corners: TL, TR, BR, BL -> cells 0, 2, 8, 6
//   edges:   top, right, bottom, left -> cells 1, 5, 7, 3

export const FACES = ["U", "L", "F", "R", "B", "D"];

export const FACE_COLORS = {
  U: "white", L: "orange", F: "green", R: "red", B: "blue", D: "yellow",
};

export const FACE_LETTERS = {
  U: "ABCD", L: "EFGH", F: "IJKL", R: "MNOP", B: "QRST", D: "UVWX",
};

export const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWX";

const CORNER_CELLS = [0, 2, 8, 6];
const EDGE_CELLS = [1, 5, 7, 3];

// ---- 3D geometry -------------------------------------------------------
// x = towards R, y = towards U, z = towards F. Cubie coordinates in {-1,0,1}.
const NORMALS = {
  U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], R: [1, 0, 0], L: [-1, 0, 0],
};

function cellPosition(face, r, c) {
  switch (face) {
    case "U": return [c - 1, 1, r - 1];
    case "D": return [c - 1, -1, 1 - r];
    case "F": return [c - 1, 1 - r, 1];
    case "B": return [1 - c, 1 - r, -1];
    case "R": return [1, 1 - r, 1 - c];
    case "L": return [-1, 1 - r, c - 1];
  }
  throw new Error("bad face " + face);
}

/** FACELETS[i] = { face, cell, pos:[x,y,z], normal:[x,y,z] } */
export const FACELETS = [];
for (const face of FACES) {
  for (let cell = 0; cell < 9; cell++) {
    const r = Math.floor(cell / 3), c = cell % 3;
    FACELETS.push({ face, cell, pos: cellPosition(face, r, c), normal: NORMALS[face] });
  }
}

export const faceletIndex = (face, cell) => FACES.indexOf(face) * 9 + cell;
export const faceOfFacelet = (i) => FACES[Math.floor(i / 9)];

// ---- letters <-> facelets ----------------------------------------------
/** CORNER_POS[letter] / EDGE_POS[letter] = facelet index of that sticker. */
export const CORNER_POS = {};
export const EDGE_POS = {};
/** FACELET_KIND[i] = "corner" | "edge" | "center"; FACELET_LETTER[i] = letter or face name. */
export const FACELET_KIND = new Array(54);
export const FACELET_LETTER = new Array(54);

for (const face of FACES) {
  const letters = FACE_LETTERS[face];
  for (let k = 0; k < 4; k++) {
    const ci = faceletIndex(face, CORNER_CELLS[k]);
    const ei = faceletIndex(face, EDGE_CELLS[k]);
    CORNER_POS[letters[k]] = ci;
    EDGE_POS[letters[k]] = ei;
    FACELET_KIND[ci] = "corner"; FACELET_LETTER[ci] = letters[k];
    FACELET_KIND[ei] = "edge"; FACELET_LETTER[ei] = letters[k];
  }
  const centre = faceletIndex(face, 4);
  FACELET_KIND[centre] = "center"; FACELET_LETTER[centre] = face;
}

// ---- pieces --------------------------------------------------------------
const posKey = (p) => p.join(",");
const det3 = (a, b, c) =>
  a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);

function faceletsAt(pos) {
  const out = [];
  FACELETS.forEach((f, i) => { if (posKey(f.pos) === posKey(pos)) out.push(i); });
  return out;
}

function pieceName(pos) {
  // e.g. [1,1,1] -> "UFR"; U/D first, then F/B, then L/R.
  let s = "";
  if (pos[1] === 1) s += "U"; else if (pos[1] === -1) s += "D";
  if (pos[2] === 1) s += "F"; else if (pos[2] === -1) s += "B";
  if (pos[0] === 1) s += "R"; else if (pos[0] === -1) s += "L";
  return s;
}

const isPrimaryFace = (face, isESliceEdge) =>
  isESliceEdge ? face === "F" || face === "B" : face === "U" || face === "D";

// Slot orders follow Kociemba's conventions (so the piece model maps cleanly to solvers).
const CORNER_SLOT_POS = [
  [1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1],       // UFR UFL UBL UBR
  [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1],   // DFR DFL DBL DBR
];
const EDGE_SLOT_POS = [
  [1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1],         // UR UF UL UB
  [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1],     // DR DF DL DB
  [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1],       // FR FL BL BR
];

/**
 * CORNERS[i] = { name, pos, facelets:[primary, cw, cw] }  — sticker order is
 * primary (U/D) first, then the others in a consistent rotational order (same
 * handedness for every corner), so co = cyclic shift is well defined.
 */
export const CORNERS = CORNER_SLOT_POS.map((pos) => {
  let fs = faceletsAt(pos);
  const p = fs.find((i) => isPrimaryFace(FACELETS[i].face, false));
  const others = fs.filter((i) => i !== p);
  let ordered = [p, others[0], others[1]];
  if (det3(...ordered.map((i) => FACELETS[i].normal)) < 0) ordered = [p, others[1], others[0]];
  return { name: pieceName(pos), pos, facelets: ordered, letters: ordered.map((i) => FACELET_LETTER[i]) };
});

/** EDGES[i] = { name, pos, facelets:[primary, secondary] } */
export const EDGES = EDGE_SLOT_POS.map((pos) => {
  const fs = faceletsAt(pos);
  const eSlice = pos[1] === 0;
  const p = fs.find((i) => isPrimaryFace(FACELETS[i].face, eSlice));
  const ordered = [p, fs.find((i) => i !== p)];
  return { name: pieceName(pos), pos, facelets: ordered, letters: ordered.map((i) => FACELET_LETTER[i]) };
});

/** Letter -> index into CORNERS / EDGES of the piece holding that sticker. */
export const CORNER_PIECE_OF = {};
export const EDGE_PIECE_OF = {};
CORNERS.forEach((c, i) => c.letters.forEach((l) => (CORNER_PIECE_OF[l] = i)));
EDGES.forEach((e, i) => e.letters.forEach((l) => (EDGE_PIECE_OF[l] = i)));

/** Face of a sticker letter (same for corners and edges), e.g. "N" -> "R". */
export const faceOfLetter = (letter) => FACES[Math.floor(LETTERS.indexOf(letter) / 4)];

export const DEFAULT_BUFFERS = { edgeBuffer: "B", cornerBuffer: "A" };
