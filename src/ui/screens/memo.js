// Memo: the letters per section as stickers, a timer, optional scramble, "I've got it".
import { el, onActions, bar, closeBtn } from "../dom.js";
import { clock } from "../format.js";
import { sequence, esc } from "../components/sticker.js";

const TITLES = { edges: "Edges", corners: "Corners" };

export function scrambleText(drill) {
  if (drill.scrambleStatus === "ready") return drill.scramble ? esc(drill.scramble) : "(solved)";
  if (drill.scrambleStatus === "unavailable") return `<span class="muted">Scramble unavailable</span>`;
  return `<span class="muted">Generating scramble…</span>`;
}

export function sectionTitle(key, letters, parity) {
  const bits = [TITLES[key], letters.length];
  if (key === "edges" && parity) bits.push(`<span class="parity">parity</span>`);
  return bits.join(" · ");
}

export function renderMemo(app) {
  const { session } = app;
  const s = session.settings;
  const { drill } = session.state;
  const scrambleBtn = s.showScramble
    ? `<button type="button" class="pill" data-act="toggleScramble" aria-expanded="false">Scramble</button>`
    : `<span class="pill ghost" aria-hidden="true"></span>`;

  const cards = drill.sections.map((k) => {
    const letters = drill.memo[k];
    const body = letters.length
      ? sequence(letters, { presentation: s.presentation, pairs: s.pairs, size: "lg" })
      : `<p class="muted">Already solved — nothing to memo.</p>`;
    return `<div class="card"><h4>${sectionTitle(k, letters, drill.parity)}</h4>${body}</div>`;
  }).join("");

  const root = el(`<section class="screen memo">
    ${bar(closeBtn, `<span class="t timer" aria-live="off">0:00.0</span>`, scrambleBtn)}
    <div class="card scramble" hidden><h4>Scramble</h4><p class="scr">${scrambleText(drill)}</p></div>
    ${cards}
    <div class="spacer"></div>
    <div class="actions"><button type="button" class="go" data-act="done">I've got it</button></div>
  </section>`);

  const timer = root.querySelector(".timer");
  const scr = root.querySelector(".scramble");
  const update = () => {
    const c = session.memoClock();
    timer.textContent = clock(c.ms);
    timer.classList.toggle("down", c.mode === "down");
    timer.classList.toggle("low", c.mode === "down" && c.ms <= 10000);
  };
  update();

  onActions(root, {
    home: () => app.home(),
    done: () => app.endMemo(),
    toggleScramble: (b) => {
      scr.hidden = !scr.hidden;
      b.setAttribute("aria-expanded", String(!scr.hidden));
      b.classList.toggle("on", !scr.hidden);
    },
  });

  return {
    el: root,
    tick: update,
    onScramble() { scr.querySelector(".scr").innerHTML = scrambleText(drill); },
    onKey(e) {
      if (e.key === " " || e.key === "Enter") { app.endMemo(); return true; }
      return false;
    },
  };
}
