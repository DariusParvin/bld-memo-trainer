// Settings (persisted). Scope and quiz live on the home screen; the rest are here.
import { el, onActions, bar } from "../dom.js";
import { accountCard } from "../components/account.js";

const ON_OFF = [[true, "On"], [false, "Off"]];
const ROWS = [
  { k: "colours", label: "Show colours", hint: "Each sticker in its colour, with its piece’s other colours alongside.", opts: ON_OFF },
  { k: "letters", label: "Show letters", hint: "Colours and letters can’t both be off. Memo drill only: typed letters always show.", opts: ON_OFF },
  { k: "memoOrder", label: "Memo order", hint: "When quizzing both: which you memorise (or trace) first.",
    opts: [["edges", "Edges first"], ["corners", "Corners first"]] },
  { k: "recallOrder", label: "Recall order", hint: "When quizzing both: which you type first. Results follow this order.",
    opts: [["corners", "Corners first"], ["edges", "Edges first"]] },
  { k: "pairs", label: "Group into pairs", opts: ON_OFF },
  { k: "oneAtATime", label: "One at a time", hint: "Memo drill only. Memo shows one sticker at a time. Swipe, tap the sides or use ← → to move.",
    opts: [[false, "Off"], [true, "On"]] },
  { k: "showScramble", label: "Show scramble during memo", hint: "Behind a “Scramble” button (also while tracing). Always shown on the result.",
    opts: [[false, "Off"], [true, "On"]] },
  { k: "cornerBuffer", label: "Corner buffer sticker", hint: "Buffer UBL. The sticker you trace from: A on top, E on the left, R at the back. Use the one your corner algorithm swaps.",
    opts: [["A", "A · top"], ["E", "E · left"], ["R", "R · back"]] },
  { k: "edgeBuffer", label: "Edge buffer sticker", hint: "Buffer UR. B on top or M on the right.",
    opts: [["B", "B · top"], ["M", "M · right"]] },
  { k: "recallDelayS", label: "Recall delay", hint: "A countdown between memo (or tracing) and typing, like executing a solve.",
    opts: [[0, "Off"], [15, "15s"], [30, "30s"], [60, "60s"]] },
];

// Turning off the last of colours / letters is not allowed: that option is disabled.
const OTHER = { colours: "letters", letters: "colours" };
const locked = (s, k, v) => v === false && k in OTHER && !s[OTHER[k]];

export function renderSettings(app) {
  const s = app.session.settings;
  const root = el(`<section class="screen settings">
    ${bar(`<button type="button" class="pill" data-act="home" aria-label="Back (Esc)">‹ Back</button>`,
      `<span class="t sub">Settings</span>`, `<span class="pill ghost" aria-hidden="true"></span>`)}
    ${accountCard(app.account)}
    ${ROWS.map((r) => `<div class="card setting">
      <h4>${r.label}</h4>
      <div class="seg" role="radiogroup" aria-label="${r.label}">
        ${r.opts.map(([v, name]) => `<button type="button" role="radio" aria-checked="${s[r.k] === v}"
          class="${s[r.k] === v ? "on" : ""}" data-act="set" data-k="${r.k}" data-v="${v}"
          ${locked(s, r.k, v) ? "disabled" : ""}>${name}</button>`).join("")}
      </div>
      ${r.hint ? `<p class="hint">${r.hint}</p>` : ""}
    </div>`).join("")}
    <div class="spacer"></div>
    <div class="actions"><button type="button" class="go" data-act="home">Done</button></div>
  </section>`);

  onActions(root, {
    home: () => app.go("home"),
    signin: () => app.account.signIn(),
    signout: () => app.account.signOut(),
    resync: () => app.account.resync(),
    set: (b) => {
      const row = ROWS.find((r) => r.k === b.dataset.k);
      const [v] = row.opts.find(([val]) => String(val) === b.dataset.v);
      app.changeSettings({ [row.k]: v });
    },
  });
  return { el: root, onKey: (e) => (e.key === "Enter" ? (app.go("home"), true) : false) };
}
