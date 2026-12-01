// A draggable 3D cube drawn with CSS 3D transforms from the facelet model (no library, works
// offline). Drag to spin; "y" turns the cube a quarter, "x2" flips it upside down; double-tap
// resets to the standard view (white top, green front).
import { FACES } from "../../cube/scheme.js";

// Each face is a square facing the viewer, then rotated into place. Sticker order inside a face
// matches the facelet model (U seen from above with B at the top; L F R B from outside with U
// at the top; D from below with F at the top). CSS: x right, y down, z towards the viewer.
const FACE_TRANSFORM = {
  U: "rotateX(90deg)", D: "rotateX(-90deg)", F: "rotateY(0deg)",
  B: "rotateY(180deg)", R: "rotateY(90deg)", L: "rotateY(-90deg)",
};
const HOME = { ax: -28, ay: -38, turn: 0, flip: 0 };

/**
 * @param {string[]} colours 54 face letters (faceletColors(f)): the colour shown at each position
 * @param {{highlight?:Set<number>, label?:string}} [o] highlight: facelets to outline (others dimmed)
 */
export function createCube3d(colours, { highlight = null, label = "Scrambled cube" } = {}) {
  const faces = FACES.map((face, fi) => {
    const cells = Array.from({ length: 9 }, (_, c) => {
      const i = fi * 9 + c;
      return `<i class="f${colours[i]}${highlight?.has(i) ? " hl" : ""}"></i>`;
    }).join("");
    return `<div class="c3-face" style="transform:${FACE_TRANSFORM[face]} translateZ(calc(var(--c3) / 2))">${cells}</div>`;
  }).join("");
  const wrap = document.createElement("div");
  wrap.className = "cube3d" + (highlight ? " marked" : "");
  wrap.setAttribute("role", "img");
  wrap.setAttribute("aria-label", label);
  wrap.innerHTML = `<div class="c3-rot">${faces}</div>`;
  const rot = wrap.firstElementChild;

  const v = { ...HOME };
  const apply = () => {
    rot.style.transform = `rotateX(${v.ax}deg) rotateY(${v.ay + v.turn}deg) rotateX(${v.flip}deg)`;
  };
  apply();

  // Drag anywhere on the cube's stage (the caller passes it to bindDrag).
  function bindDrag(target) {
    let last = null;
    target.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      last = { x: e.clientX, y: e.clientY };
      rot.classList.add("dragging");
      target.setPointerCapture?.(e.pointerId);
    });
    target.addEventListener("pointermove", (e) => {
      if (!last) return;
      v.ay += (e.clientX - last.x) * 0.6;
      v.ax = Math.max(-90, Math.min(90, v.ax - (e.clientY - last.y) * 0.6));
      last = { x: e.clientX, y: e.clientY };
      apply();
    });
    const end = () => { last = null; rot.classList.remove("dragging"); };
    target.addEventListener("pointerup", end);
    target.addEventListener("pointercancel", end);
    target.addEventListener("dblclick", () => api.reset());
  }

  const api = {
    el: wrap,
    bindDrag,
    turnY(dir = 1) { v.turn -= 90 * dir; apply(); }, // y: R comes to the front
    flipX() { v.flip = v.flip ? 0 : 180; apply(); },
    nudge(dx, dy) { v.ay += dx; v.ax = Math.max(-90, Math.min(90, v.ax + dy)); apply(); },
    reset() { Object.assign(v, HOME); apply(); },
  };
  return api;
}
