// Memo: the memo per section (or one item at a time), a timer, optional scramble, "I've got it".
import { el, onActions, bar, closeBtn } from "../dom.js";
import { clock } from "../format.js";
import { sequence, tile, esc, kindOf, displayOf } from "../components/sticker.js";
import { memoItems } from "../../drill/session.js";

const TITLES = { edges: "Edges", corners: "Corners" };
const SWIPE_PX = 40;

export function scrambleText(drill) {
  if (drill.scrambleStatus === "ready") return drill.scramble ? esc(drill.scramble) : "(solved)";
  if (drill.scrambleStatus === "unavailable") return `<span class="muted">Scramble unavailable</span>`;
  return `<span class="muted">Generating scramble…</span>`;
}

/** Section name as a coloured tag (edges / corners each have their own tint). */
export const secTag = (key) => `<span class="sec-tag" data-sec="${key}">${TITLES[key]}</span>`;

export function sectionTitle(key, letters, parity) {
  const bits = [secTag(key), letters.length];
  if (key === "edges" && parity) bits.push(`<span class="parity">parity</span>`);
  return bits.join(" · ");
}

// All sections at once (edges card, corners card), grouped into pairs if set.
function groupedHTML(drill, s) {
  const show = displayOf(s);
  return drill.sections.map((k) => {
    const letters = drill.memo[k];
    const body = letters.length
      ? sequence(letters, { ...show, kind: kindOf(k), pairs: s.pairs, size: "lg" })
      : `<p class="muted">Already solved — nothing to memo.</p>`;
    return `<div class="card memo-sec" data-sec="${k}"><h4>${sectionTitle(k, letters, drill.parity)}</h4>${body}</div>`;
  }).join("");
}

// One item at a time: position, progress segments, a single big item, ‹ › navigation.
function soloHTML(drill) {
  const items = memoItems(drill);
  const segs = drill.sections.filter((k) => drill.memo[k].length).map((k) =>
    `<span class="segs" data-sec="${k}">${items.map((it, j) => (it.section === k ? `<i data-j="${j}"></i>` : "")).join("")}</span>`,
  ).join("");
  const empty = drill.sections.filter((k) => !drill.memo[k].length)
    .map((k) => `<p class="muted solo-note">${secTag(k)} already solved</p>`).join("");
  return `<div class="card solo">
      <h4 class="pos" aria-live="polite"></h4>
      <div class="progress" aria-hidden="true">${segs}</div>
      <div class="stage" role="group" aria-label="Memo item. Swipe, tap the sides or use the arrow keys to move.">
        <button type="button" class="nav prev" data-dir="-1" aria-label="Previous (←)">‹</button>
        <div class="item"></div>
        <button type="button" class="nav next" data-dir="1" aria-label="Next (→)">›</button>
      </div>
      ${empty}
    </div>`;
}

export function renderMemo(app) {
  const { session } = app;
  const s = session.settings;
  const { drill } = session.state;
  const solo = s.oneAtATime;
  const scrambleBtn = s.showScramble
    ? `<button type="button" class="pill" data-act="toggleScramble" aria-expanded="false">Scramble</button>`
    : `<span class="pill ghost" aria-hidden="true"></span>`;

  const root = el(`<section class="screen memo ${solo ? "one" : ""}">
    ${bar(closeBtn, `<span class="t timer" aria-live="off">0:00.0</span>`, scrambleBtn)}
    <div class="card scramble" hidden><h4>Scramble</h4><p class="scr">${scrambleText(drill)}</p></div>
    ${solo ? soloHTML(drill) : groupedHTML(drill, s)}
    <div class="spacer"></div>
    <div class="actions"><button type="button" class="go" data-act="done">I've got it</button></div>
  </section>`);

  const timer = root.querySelector(".timer");
  const scr = root.querySelector(".scramble");
  const update = () => { timer.textContent = clock(session.memoElapsed()); };
  update();

  // One at a time: "I've got it" unlocks once every item has been shown at least once.
  const doneBtn = root.querySelector('[data-act="done"]');
  let allSeen = !solo || memoItems(drill).length === 0;
  // Until then the same button steps forward ("Next"), so it's never a dead end.
  const setProgress = (seen, total) => {
    allSeen = seen >= total;
    doneBtn.textContent = allSeen ? "I've got it" : "Next ›";
    doneBtn.classList.toggle("next", !allSeen);
  };
  const finish = () => { if (allSeen) app.endMemo(); else go(1); };

  onActions(root, {
    home: () => app.home(),
    done: finish,
    toggleScramble: (b) => {
      scr.hidden = !scr.hidden;
      b.setAttribute("aria-expanded", String(!scr.hidden));
      b.classList.toggle("on", !scr.hidden);
    },
  });

  let go = () => false;
  if (solo) go = bindSolo(root, session, drill, s, setProgress);

  return {
    el: root,
    tick: update,
    onScramble() { scr.querySelector(".scr").innerHTML = scrambleText(drill); },
    onKey(e) {
      if (e.key === " " || e.key === "Enter") { finish(); return true; }
      if (e.key === "ArrowRight") return go(1);
      if (e.key === "ArrowLeft") return go(-1);
      return false;
    },
  };
}

/** Wire one-at-a-time navigation. Returns go(dir) for the keyboard. */
function bindSolo(root, session, drill, s, onProgress) {
  const items = memoItems(drill);
  const show = displayOf(s);
  const pos = root.querySelector(".pos");
  const item = root.querySelector(".item");
  const prev = root.querySelector(".nav.prev"), next = root.querySelector(".nav.next");
  const segs = [...root.querySelectorAll(".segs i")];
  const seen = new Set();

  const render = () => {
    const j = session.state.memoIndex;
    const it = items[j];
    seen.add(j);
    const total = drill.memo[it.section].length;
    const parity = it.section === "edges" && drill.parity ? ` · <span class="parity">parity</span>` : "";
    pos.innerHTML = `${secTag(it.section)} <b>${it.i + 1}</b> / ${total}${parity}`;
    item.innerHTML = tile(it.letter, { ...show, kind: kindOf(it.section), size: "xl" });
    item.dataset.j = j;
    segs.forEach((sg) => {
      const k = +sg.dataset.j;
      sg.className = k === j ? "now" : seen.has(k) ? "seen" : "";
    });
    prev.disabled = j === 0;
    next.disabled = j === items.length - 1;
    onProgress(seen.size, items.length);
  };

  const go = (dir) => {
    const before = session.state.memoIndex;
    if (session.viewItem(before + dir) !== before) render();
    return true;
  };

  // Swipe left/right, or tap: the ‹ › buttons, else the left / right half of the stage.
  const stage = root.querySelector(".stage");
  let start = null;
  stage.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  stage.addEventListener("pointercancel", () => { start = null; });
  stage.addEventListener("pointerup", (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    start = null;
    if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(dy)) { go(dx < 0 ? 1 : -1); return; }
    if (Math.abs(dx) > 12 || Math.abs(dy) > 12) return; // a drag, not a tap
    const btn = e.target.closest(".nav");
    if (btn) { go(+btn.dataset.dir); return; }
    const r = stage.getBoundingClientRect();
    go(e.clientX < r.left + r.width / 2 ? -1 : 1);
  });
  // Keyboard activation of the ‹ › buttons (pointer taps are handled above).
  stage.addEventListener("click", (e) => {
    const btn = e.target.closest(".nav");
    if (btn && e.detail === 0) go(+btn.dataset.dir);
  });

  render();
  return go;
}
