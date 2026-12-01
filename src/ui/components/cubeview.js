// Cube viewer: a dark stage with the draggable 3D cube or a flat net (3D / Net tabs) and quick
// view buttons. Used by the trace screen (scrambled cube) and the trace result (what's left).
import { createCube3d } from "./cube3d.js";
import { netHTML } from "./net.js";

let lastTab = "3d"; // remembered for the session, so the next cube opens the same way

/**
 * @param {string[]} colours 54 face letters
 * @param {{highlight?:Set<number>, small?:boolean, hint?:string, label?:string}} [o]
 *   hint replaces the default "drag to rotate" line (which is hidden in the Net view)
 * @returns {{el:HTMLElement, onKey:(e:KeyboardEvent)=>boolean}}
 */
export function cubeView(colours, { highlight = null, small = false, hint = "", label } = {}) {
  const el = document.createElement("div");
  el.className = "cube-stage" + (small ? " small" : "");
  el.innerHTML = `
    <div class="cv-tabs" role="radiogroup" aria-label="View">
      <button type="button" role="radio" data-cv="3d">3D</button><button type="button" role="radio" data-cv="net">Net</button>
    </div>
    <div class="cv-views">
      <button type="button" data-cv="y" aria-label="Turn the cube a quarter (y)">y</button>
      <button type="button" data-cv="x2" aria-label="Flip the cube upside down (x2)">x2</button>
      <button type="button" data-cv="reset" aria-label="Reset view">⟲</button>
    </div>
    <div class="cv-body"></div>
    <p class="cv-hint">${hint || `<span class="cv-drag">drag to rotate · double‑tap to reset</span>`}</p>`;
  const body = el.querySelector(".cv-body");
  const cube = createCube3d(colours, { highlight, label });
  cube.bindDrag(el);
  const net = document.createElement("div");
  net.className = "cv-net";
  net.innerHTML = netHTML({ colours, hit: highlight ?? new Set() });

  const show = (tab) => {
    lastTab = tab;
    body.replaceChildren(tab === "3d" ? cube.el : net);
    el.classList.toggle("is-net", tab === "net");
    el.querySelectorAll(".cv-tabs button").forEach((b) => {
      const on = b.dataset.cv === tab;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", String(on));
    });
  };
  show(lastTab);

  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-cv]");
    if (!b) return;
    b.blur();
    const a = b.dataset.cv;
    if (a === "3d" || a === "net") show(a);
    else {
      if (lastTab !== "3d") show("3d");
      if (a === "y") cube.turnY(1);
      else if (a === "x2") cube.flipX();
      else cube.reset();
    }
  });

  return {
    el,
    onKey(e) {
      const step = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, 20], ArrowDown: [0, -20] }[e.key];
      if (step) { if (lastTab !== "3d") show("3d"); cube.nudge(...step); return true; }
      if (e.key === "y" || e.key === "Y") { cube.turnY(e.shiftKey ? -1 : 1); return true; }
      if (e.key === "x" || e.key === "X") { cube.flipX(); return true; }
      return false;
    },
  };
}
