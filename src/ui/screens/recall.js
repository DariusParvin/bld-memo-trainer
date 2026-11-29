// Recall: typed letters per section (tap a section to focus it), face keypad, Check.
import { el, onActions, bar, closeBtn } from "../dom.js";
import { sequence, emptyTile, kindOf } from "../components/sticker.js";
import { keypadHTML, bindKeypad, buzz } from "../components/keypad.js";
import { LETTERS } from "../../cube/scheme.js";

const TITLES = { edges: "Edges", corners: "Corners" };

export function renderRecall(app) {
  const { session } = app;
  const s = session.settings;
  const st = session.state;
  const { drill } = st;

  const root = el(`<section class="screen recall">
    ${bar(closeBtn, `<span class="t sub">Recall</span>`,
      `<button type="button" class="pill icon" data-act="back" aria-label="Delete (Backspace)">⌫</button>`)}
    <div class="sections">
      ${drill.sections.map((k) => `<button type="button" class="card section" data-act="focus" data-v="${k}">
        <h4></h4><div class="typed"></div></button>`).join("")}
    </div>
    <div class="spacer"></div>
    <div class="actions">
      ${keypadHTML()}
      <button type="button" class="go check" data-act="check">Check</button>
    </div>
  </section>`);

  const cards = [...root.querySelectorAll(".section")];
  const update = () => {
    cards.forEach((card) => {
      const k = card.dataset.v;
      const typed = st.recall[k], expected = drill.memo[k].length;
      const active = st.active === k;
      card.classList.toggle("active", active);
      card.setAttribute("aria-pressed", String(active));
      card.querySelector("h4").textContent = `${TITLES[k]} · ${typed.length} / ${expected}`;
      card.querySelector(".typed").innerHTML = sequence(typed, {
        // Recall is typed letters, so typed items always show their letter (on a token if colours are on).
        colours: s.colours, letters: true, kind: kindOf(k), pairs: s.pairs, size: "sm",
        tail: active ? emptyTile("sm", "cursor") : typed.length ? "" : emptyTile("sm"),
      });
    });
  };
  update();

  const press = (k) => { if (session.type(k)) update(); };
  const back = () => { if (session.backspace()) update(); };
  bindKeypad(root, press);

  onActions(root, {
    home: () => app.home(),
    back: () => { buzz(); back(); },
    focus: (b) => { session.focus(b.dataset.v); update(); },
    check: () => app.check(),
  });

  return {
    el: root,
    onKey(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return false;
      const k = e.key.toUpperCase();
      if (k.length === 1 && LETTERS.includes(k)) { press(k); return true; }
      if (e.key === "Backspace") { back(); return true; }
      if (e.key === "Enter") { app.check(); return true; }
      return false;
    },
  };
}
