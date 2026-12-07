// Face keypad: 6 rows (U L F R B D) x 4 letters, each key in its face colour.
import { FACES, FACE_LETTERS } from "../../cube/scheme.js";

export function keypadHTML() {
  const rows = FACES.map((f) =>
    [...FACE_LETTERS[f]].map((l) => `<button type="button" class="key f${f}" data-key="${l}" aria-label="${l}">${l}</button>`).join(""),
  ).join("");
  return `<div class="keypad" role="group" aria-label="Letter keypad">${rows}</div>`;
}

export const buzz = () => { try { navigator.vibrate?.(10); } catch { /* unsupported */ } };

/** Time of the last keypad press (performance.now), see recall's section-switch guard. */
export let lastKeyAt = -Infinity;

/**
 * Wire keypad presses. Uses pointerdown for instant response on phones (no click delay,
 * no double-tap zoom: touch-action is set in CSS), and click for keyboard activation.
 * The touch's own click is cancelled: a letter can grow the cards above the keypad and push
 * it down, and the late click would then land on whatever is now under the finger (e.g. the
 * Edges card, switching section).
 */
export function bindKeypad(root, onKey) {
  const kp = root.querySelector(".keypad");
  kp.addEventListener("touchstart", (e) => { if (e.target.closest("[data-key]")) e.preventDefault(); }, { passive: false });
  kp.addEventListener("pointerdown", (e) => {
    const b = e.target.closest("[data-key]");
    if (!b) return;
    e.preventDefault();
    buzz();
    b.classList.add("down");
    setTimeout(() => b.classList.remove("down"), 90);
    lastKeyAt = performance.now();
    onKey(b.dataset.key);
  });
  kp.addEventListener("click", (e) => {
    const b = e.target.closest("[data-key]");
    if (b && e.detail === 0) onKey(b.dataset.key); // keyboard-activated button only
  });
}
