// Trace (trace mode): the scrambled cube to inspect, a timer and "Done tracing". No memo is shown:
// the user traces it themselves and types their letters on the next screen.
import { el, onActions, bar, closeBtn } from "../dom.js";
import { clock } from "../format.js";
import { cubeView } from "../components/cubeview.js";
import { scrambleText } from "./memo.js";
import { toFacelets, faceletColors } from "../../cube/state.js";
import { faceOfLetter } from "../../cube/scheme.js";

export const FACE_NAME = { U: "top", D: "bottom", F: "front", B: "back", L: "left", R: "right" };
const JOB = {
  edges: (b) => `edges (buffer UR, from sticker <b>${b.edgeBuffer}</b> on the ${FACE_NAME[faceOfLetter(b.edgeBuffer)]})`,
  corners: (b) => `corners (buffer UBL, from sticker <b>${b.cornerBuffer}</b> on the ${FACE_NAME[faceOfLetter(b.cornerBuffer)]})`,
};

export function renderTrace(app) {
  const { session } = app;
  const s = session.settings;
  const { drill } = session.state;
  const scrambleBtn = s.showScramble
    ? `<button type="button" class="pill" data-act="toggleScramble" aria-expanded="false">Scramble</button>`
    : `<span class="pill ghost" aria-hidden="true"></span>`;

  const root = el(`<section class="screen trace">
    ${bar(closeBtn, `<span class="t timer" aria-live="off">0:00.0</span>`, scrambleBtn)}
    <div class="card scramble" hidden><h4>Scramble</h4><p class="scr">${scrambleText(drill)}</p></div>
    <div class="cv-slot"></div>
    <div class="card job"><h4>Your job</h4>
      <p>Trace the ${drill.sections.map((k) => JOB[k](drill.buffers)).join(" and ")} yourself, as in a real solve, then type your letters.
      Any valid order passes.</p></div>
    <div class="spacer"></div>
    <div class="actions"><button type="button" class="go" data-act="done">Done tracing</button></div>
  </section>`);

  const view = cubeView(faceletColors(toFacelets(drill.state)));
  root.querySelector(".cv-slot").replaceWith(view.el);

  const timer = root.querySelector(".timer");
  const scr = root.querySelector(".scramble");
  const update = () => { timer.textContent = clock(session.memoElapsed()); };
  update();

  onActions(root, {
    home: () => app.home(),
    done: () => app.endMemo(),
    toggleScramble: (b) => {
      scr.hidden = !scr.hidden;
      b.classList.toggle("on", !scr.hidden);
      b.setAttribute("aria-expanded", String(!scr.hidden));
    },
  });

  return {
    el: root,
    tick: update,
    onScramble() { scr.querySelector(".scr").innerHTML = scrambleText(drill); },
    onKey(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return false;
      if (e.key === " " || e.key === "Enter") { app.endMemo(); return true; }
      return view.onKey(e);
    },
  };
}
