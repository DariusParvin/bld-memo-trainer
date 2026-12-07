// One-time "before you start" popup: what the app assumes (parity ignored, which buffer stickers).
import { el } from "../dom.js";
import { FACE_NAME } from "../screens/trace.js";
import { faceOfLetter } from "../../cube/scheme.js";

/**
 * @param {{edgeBuffer:string, cornerBuffer:string}} settings
 * @param {{ok:()=>void, settings:()=>void}} on
 * @returns {{el:HTMLElement, onKey:(e:KeyboardEvent)=>boolean}}
 */
export function introDialog({ edgeBuffer, cornerBuffer, memoOrder, recallOrder }, on) {
  const where = (l) => `<b>${l}</b> (${FACE_NAME[faceOfLetter(l)]})`;
  const seq = (first) => (first === "corners" ? "corners, then edges" : "edges, then corners");
  const root = el(`<div class="overlay" role="dialog" aria-modal="true" aria-labelledby="intro-t">
    <div class="dialog card">
      <h3 id="intro-t">Before you start</h3>
      <ul>
        <li><b>Parity is ignored.</b> Edges and corners are traced and checked separately, with no parity step.</li>
        <li><b>Buffers:</b> edges from sticker ${where(edgeBuffer)} of UR, corners from sticker ${where(cornerBuffer)} of UBL.</li>
        <li><b>Order:</b> memorise ${seq(memoOrder)}; recall ${seq(recallOrder)}.</li>
      </ul>
      <p class="muted">Use the stickers your swap algorithms use. You can change all of this any time in Settings.</p>
      <div class="dialog-actions">
        <button type="button" class="go secondary" data-act="settings">Change in Settings</button>
        <button type="button" class="go" data-act="ok">OK, start</button>
      </div>
    </div>
  </div>`);
  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (b) on[b.dataset.act]();
  });
  return {
    el: root,
    onKey(e) {
      if (e.key === "Enter" || e.key === " ") { on.ok(); return true; }
      return false;
    },
  };
}
