// Trace result: ✓ if the user's letters solve the cube (any valid order), else ✕ with the first
// letter that went wrong, what the buffer held there, and the cube as left by their letters.
import { el, onActions, bar, closeBtn } from "../dom.js";
import { secs, plural } from "../format.js";
import { sequence, kindOf } from "../components/sticker.js";
import { cubeView } from "../components/cubeview.js";
import { scrambleText } from "./memo.js";
import { simulate, pieceColours, otherBufferSticker } from "../../cube/simulate.js";
import { toFacelets, faceletColors } from "../../cube/state.js";
import { faceOfLetter } from "../../cube/scheme.js";
import { FACE_NAME } from "./trace.js";

const TITLES = { edges: "edges", corners: "corners" };
const PIECE = { edges: "edge", corners: "corner" };

const BUFFER_OPT = { edges: "edgeBuffer", corners: "cornerBuffer" };

const pairsText = (letters) => letters.join("").replace(/(..)(?=.)/g, "$1 ");

/** Plain-English explanation of a section's first error (fe.kind = the step kind at fe.index). */
export function explainError(section, letters, fe) {
  const ctx = fe.index === 0 ? "At the start," : `After <b>${pairsText(letters.slice(0, fe.index))}</b>,`;
  if (fe.home) {
    const lead = `${ctx} the buffer piece is back home, so the next letter starts a new cycle at an unsolved ${PIECE[section]}.`;
    if (fe.got == null) return `${lead} You stopped there, with ${TITLES[section]} still unsolved.`;
    return `${lead} You wrote <b>${fe.got}</b>, ${fe.kind === "buffer" ? "which is on the buffer piece" : "but that piece is already solved"}.`;
  }
  const lead = `${ctx} the buffer holds the ${pieceColours(section, fe.held)} ${PIECE[section]}, so the next target is <b>${fe.held}</b>.`;
  return fe.got == null ? `${lead} You stopped there.` : `${lead} You wrote <b>${fe.got}</b>.`;
}

export function renderTraceResult(app) {
  const { session } = app;
  const s = session.settings;
  const { drill, result } = session.state;
  const { sim, attempt } = result;
  const f = toFacelets(drill.state);
  const appSim = simulate(f, drill.memo, drill.buffers); // the app's own trace, for its cycle breaks
  const multi = drill.recallSections.length > 1;

  const sectionCard = (k) => {
    const r = sim.sections[k];
    const mine = [...attempt.recall[k]];
    const theirs = drill.memo[k];
    const fe = r.firstError && { ...r.firstError, kind: r.steps[r.firstError.index] };
    const classOf = (i) => (fe && i === fe.index ? "wrong" : fe && i > fe.index ? "after" : r.steps[i] === "break" ? "brk" : "");
    const body = mine.length
      ? sequence(mine, { colours: s.colours, letters: true, kind: kindOf(k), pairs: s.pairs, size: "sm", classOf })
      : `<p class="muted">Nothing typed</p>`;

    let note;
    if (fe) {
      note = `<p class="note bad">${explainError(k, mine, fe)}</p>`;
      const alt = otherBufferSticker(f, k, mine, drill.buffers);
      if (alt) {
        const usual = drill.buffers[BUFFER_OPT[k]];
        note += `<p class="note">Your letters would work if you read the buffer’s ${FACE_NAME[faceOfLetter(alt)]} sticker (<b>${alt}</b>).
          Your buffer sticker is set to <b>${usual}</b>, on the ${FACE_NAME[faceOfLetter(usual)]} face. If your algorithm uses ${alt}, change it in Settings.</p>`;
      }
    }
    else if (!mine.length) note = `<p class="note">Already solved: nothing to trace.</p>`;
    else {
      const bits = [];
      const exact = mine.join("") === theirs.join("");
      if (r.unusual) bits.push("Solves it, though not in the usual Old Pochmann order (e.g. a redundant swap).");
      else if (exact) bits.push("Exactly the app’s trace.");
      else {
        const brk = (letters, steps) => letters.filter((_, i) => steps[i] === "break").join(" ");
        const mb = brk(mine, r.steps), tb = brk(theirs, appSim.sections[k].steps);
        if (mb !== tb) bits.push(`Your cycle breaks: <b>${mb || "none"}</b>; the app’s: <b>${tb || "none"}</b>. Both work.`);
        else bits.push("Different from the app’s trace, and it works.");
      }
      const d = mine.length - theirs.length;
      if (!exact || r.unusual) bits.push(d === 0 ? "Same length as the app’s trace." : d > 0 ? `${plural(d, "letter")} longer than the app’s trace.` : `${plural(-d, "letter")} shorter than the app’s trace!`);
      note = `<p class="note">${bits.join(" ")}</p>`;
    }
    const breaks = r.steps.slice(0, fe ? fe.index : undefined).includes("break");
    const legend = breaks ? `<p class="legend-line"><i class="sw-brk"></i> cycle break (start of a new cycle)</p>` : "";
    const mark = r.solved ? `<span class="ok">✓</span>` : `<span class="bad">✕</span>`;
    return `<div class="card res trace-sec"><h4>${mark} Your ${TITLES[k]}</h4>${body}${legend}${note}
      <p class="app-trace">App’s trace: <b>${theirs.length ? pairsText(theirs) : "(solved)"}</b></p></div>`;
  };

  const status = drill.recallSections.map((k) => `${TITLES[k][0].toUpperCase()}${TITLES[k].slice(1)} ${sim.sections[k].solved ? "✓" : "✕"}`).join(" · ");
  const root = el(`<section class="screen result trace-result">
    ${bar(closeBtn, `<span class="t sub">Result</span>`, `<span class="pill ghost" aria-hidden="true"></span>`)}
    <div class="card">
      <div class="verdict">
        <div class="badge ${sim.solved ? "ok" : "no"}" aria-hidden="true">${sim.solved ? "✓" : "✕"}</div>
        <div class="score-text">
          <b>${sim.solved ? "Valid, solves it" : "Doesn’t solve"}</b>
          <span>Trace ${secs(attempt.memoMs)} · Letters ${secs(attempt.recallMs)}</span>
          ${multi ? `<span class="muted">${status}</span>` : ""}
        </div>
      </div>
    </div>
    ${drill.recallSections.map(sectionCard).join("")}
    <div class="cv-slot"></div>
    <div class="card"><h4>Scramble</h4><p class="scr">${scrambleText(drill)}</p></div>
    <div class="spacer"></div>
    <div class="actions sticky"><button type="button" class="go" data-act="next">Next cube</button></div>
  </section>`);

  // The cube: as scrambled, and (if the letters don't solve) as left by them.
  const views = { scrambled: () => cubeView(faceletColors(f), { small: true, hint: "the scrambled cube", label: "The scrambled cube" }) };
  if (!sim.solved) {
    const failed = drill.recallSections.filter((k) => !sim.sections[k].solved);
    const hl = new Set(failed.flatMap((k) => sim.sections[k].unsolved));
    const left = failed.map((k) => plural(sim.sections[k].unsolvedPieces, PIECE[k])).join(" and ");
    views.after = () => cubeView(faceletColors(sim.after), { highlight: hl, small: true, hint: `after your letters: ${left} still unsolved`, label: "The cube after your letters" });
  }
  const box = el(`<div class="card cube-card"><h4>The cube</h4>
    ${views.after ? `<div class="seg" role="radiogroup" aria-label="Cube shown">
      <button type="button" role="radio" data-cube="scrambled">Scrambled</button><button type="button" role="radio" data-cube="after">After your letters</button></div>` : ""}
    <div class="cv-slot"></div></div>`);
  let view = null;
  const showCube = (which) => {
    view = views[which]();
    box.querySelector(".cv-slot, .cube-stage").replaceWith(view.el);
    box.querySelectorAll("[data-cube]").forEach((b) => {
      b.classList.toggle("on", b.dataset.cube === which);
      b.setAttribute("aria-checked", String(b.dataset.cube === which));
    });
  };
  box.addEventListener("click", (e) => { const b = e.target.closest("[data-cube]"); if (b) showCube(b.dataset.cube); });
  root.querySelector(".cv-slot").replaceWith(box);
  showCube(views.after ? "after" : "scrambled");

  onActions(root, {
    home: () => app.home(),
    next: () => app.next(),
  });

  return {
    el: root,
    onScramble() { root.querySelector(".scr").innerHTML = scrambleText(drill); },
    onKey(e) {
      if (e.key === "Enter" || e.key === " ") { app.next(); return true; }
      return view ? view.onKey(e) : false;
    },
  };
}
