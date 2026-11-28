// Settings (persisted). Scope and quiz live on the home screen; the rest are here.
import { el, onActions, bar } from "../dom.js";

const ROWS = [
  { k: "presentation", label: "Presentation", opts: [["stickers", "Stickers"], ["letters", "Letters"]] },
  { k: "pairs", label: "Group into pairs", opts: [[true, "On"], [false, "Off"]] },
  { k: "showScramble", label: "Show scramble during memo", hint: "Behind a “Scramble” button. Always shown on the result.",
    opts: [[false, "Off"], [true, "On"]] },
  { k: "timeLimitS", label: "Memo time limit", hint: "When time runs out, recall starts.",
    opts: [[0, "Off"], [30, "30s"], [60, "60s"], [90, "90s"], [120, "120s"]] },
  { k: "recallDelayS", label: "Recall delay", hint: "A countdown between memo and recall, like executing a solve.",
    opts: [[0, "Off"], [15, "15s"], [30, "30s"], [60, "60s"]] },
];

export function renderSettings(app) {
  const s = app.session.settings;
  const root = el(`<section class="screen settings">
    ${bar(`<button type="button" class="pill" data-act="home" aria-label="Back (Esc)">‹ Back</button>`,
      `<span class="t sub">Settings</span>`, `<span class="pill ghost" aria-hidden="true"></span>`)}
    ${ROWS.map((r) => `<div class="card setting">
      <h4>${r.label}</h4>
      <div class="seg" role="radiogroup" aria-label="${r.label}">
        ${r.opts.map(([v, name]) => `<button type="button" role="radio" aria-checked="${s[r.k] === v}"
          class="${s[r.k] === v ? "on" : ""}" data-act="set" data-k="${r.k}" data-v="${v}">${name}</button>`).join("")}
      </div>
      ${r.hint ? `<p class="hint">${r.hint}</p>` : ""}
    </div>`).join("")}
    <div class="spacer"></div>
    <div class="actions"><button type="button" class="go" data-act="home">Done</button></div>
  </section>`);

  onActions(root, {
    home: () => app.go("home"),
    set: (b) => {
      const row = ROWS.find((r) => r.k === b.dataset.k);
      const [v] = row.opts.find(([val]) => String(val) === b.dataset.v);
      app.changeSettings({ [row.k]: v });
    },
  });
  return { el: root, onKey: (e) => (e.key === "Enter" ? (app.go("home"), true) : false) };
}
