// Recall: typed letters per section, face keypad. Sections are switched explicitly (Edges / Corners
// switch, tapping a section, or the main button) — never automatically, which would reveal the
// expected length. The main button reads "Corners →" until the last section, then "Check".
import { el, onActions, bar, closeBtn } from "../dom.js";
import { sequence, emptyTile, kindOf } from "../components/sticker.js";
import { keypadHTML, bindKeypad, buzz, lastKeyAt } from "../components/keypad.js";
import { LETTERS } from "../../cube/scheme.js";
import { secTag } from "./memo.js";

const TITLES = { edges: "Edges", corners: "Corners" };

export function renderRecall(app) {
  const { session } = app;
  const s = session.settings;
  const st = session.state;
  const { drill } = st;

  const trace = drill.mode === "trace";
  const root = el(`<section class="screen recall">
    ${bar(closeBtn, `<span class="t sub">${trace ? "Your letters" : "Recall"}</span>`,
      `<button type="button" class="pill icon" data-act="back" aria-label="Delete (Backspace)">⌫</button>`)}
    ${drill.recallSections.length > 1 ? `<div class="seg recall-switch" role="radiogroup" aria-label="Section">
      ${drill.recallSections.map((k) => `<button type="button" role="radio" data-act="focus" data-v="${k}" data-sec="${k}">${TITLES[k]}</button>`).join("")}
    </div>` : ""}
    <div class="sections">
      ${drill.recallSections.map((k) => `<button type="button" class="card section" data-act="focus" data-v="${k}" data-sec="${k}">
        <h4></h4><div class="typed"></div></button>`).join("")}
    </div>
    <div class="spacer"></div>
    <div class="actions">
      ${keypadHTML()}
      <button type="button" class="go check" data-act="main">Check</button>
    </div>
  </section>`);

  const cards = [...root.querySelectorAll(".section")];
  const switches = [...root.querySelectorAll(".recall-switch button")];
  const mainBtn = root.querySelector('[data-act="main"]');
  const update = () => {
    switches.forEach((b) => {
      const on = b.dataset.v === st.active;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", String(on));
    });
    const nxt = session.nextSection();
    mainBtn.textContent = nxt ? `${TITLES[nxt]} →` : "Check";
    cards.forEach((card) => {
      const k = card.dataset.v;
      const typed = st.recall[k];
      const active = st.active === k;
      card.classList.toggle("active", active);
      card.setAttribute("aria-pressed", String(active));
      // No counts here: they would reveal how many letters are expected.
      card.querySelector("h4").innerHTML = secTag(k);
      card.querySelector(".typed").innerHTML = sequence(typed, {
        // Recall is typed letters, so typed items always show their letter (on a token if colours are on).
        colours: s.colours, letters: true, kind: kindOf(k), pairs: s.pairs, size: "sm",
        tail: active ? emptyTile("sm", "cursor") : typed.length ? "" : emptyTile("sm"),
      });
    });
  };
  update();

  const mainAction = () => {
    const nxt = session.nextSection();
    if (nxt) { session.focus(nxt); update(); } else app.check();
  };
  const press = (k) => { if (session.type(k)) update(); };
  const back = () => { if (session.backspace()) update(); };
  bindKeypad(root, press);

  onActions(root, {
    home: () => app.home(),
    back: () => { buzz(); back(); },
    focus: (b) => {
      // A tap that started on the keypad never switches section (see bindKeypad).
      if (performance.now() - lastKeyAt < 600) return;
      session.focus(b.dataset.v); update();
    },
    main: () => mainAction(),
  });

  return {
    el: root,
    onKey(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return false;
      const k = e.key.toUpperCase();
      if (k.length === 1 && LETTERS.includes(k)) { press(k); return true; }
      if (e.key === "Backspace") { back(); return true; }
      if (e.key === "Enter") { mainAction(); return true; }
      if (e.key === "Tab" && drill.recallSections.length > 1) {
        const order = drill.recallSections;
        session.focus(order[(order.indexOf(st.active) + 1) % order.length]); update(); return true;
      }
      return false;
    },
  };
}
