// Home / setup: what to scramble (mode cards), what to quiz, today's summary, Start.
import { el, onActions } from "../dom.js";
import { secs } from "../format.js";
import { effectiveQuiz } from "../../drill/session.js";
import { todaySummary } from "../../stats/summary.js";

const SCOPES = [
  { id: "full", name: "Full cube", sub: "every piece", rows: [1, 1, 1] },
  { id: "U", name: "Top layer", sub: "U pieces only", rows: [1, 0, 0] },
  { id: "E", name: "Middle slice", sub: "E edges only", rows: [0, 1, 0] },
  { id: "D", name: "Bottom layer", sub: "D pieces only", rows: [0, 0, 1] },
];
const QUIZ = [
  { id: "both", name: "Both" },
  { id: "edges", name: "Edges" },
  { id: "corners", name: "Corners" },
];

const mini = (rows) =>
  `<span class="mini">${rows.map((on) => `<i class="${on ? "h" : ""}"></i>`.repeat(3)).join("")}</span>`;

export const logo = `<span class="logo" aria-hidden="true">${["U", "F", "R", "B", "U", "L", "D", "R", "F"]
  .map((f) => `<i class="f${f}"></i>`).join("")}</span>`;

export function renderHome(app) {
  const s = app.session.settings;
  const quiz = effectiveQuiz(s);
  const today = todaySummary(app.store.loadAttempts());
  const acc = today.accuracy == null ? "–" : `${Math.round(today.accuracy * 100)}%`;

  const root = el(`<section class="screen home">
    <header class="bar">
      <div class="brand">${logo}<span class="title">BLD Memo</span></div>
      <button type="button" class="pill" data-act="settings">Settings</button>
    </header>
    <div class="card">
      <h4>What to scramble</h4>
      <div class="modes" role="radiogroup" aria-label="Scramble scope">
        ${SCOPES.map((m) => `<button type="button" role="radio" aria-checked="${s.scope === m.id}"
            class="mode ${s.scope === m.id ? "on" : ""}" data-act="scope" data-v="${m.id}">
            ${mini(m.rows)}<b>${m.name}</b><small>${m.sub}</small></button>`).join("")}
      </div>
    </div>
    <div class="card">
      <h4>Quiz on</h4>
      <div class="seg" role="radiogroup" aria-label="Quiz on">
        ${QUIZ.map((q) => {
          const disabled = s.scope === "E" && q.id !== "edges";
          return `<button type="button" role="radio" aria-checked="${quiz === q.id}" class="${quiz === q.id ? "on" : ""}"
            data-act="quiz" data-v="${q.id}" ${disabled ? "disabled" : ""}>${q.name}</button>`;
        }).join("")}
      </div>
      ${s.scope === "E" ? `<p class="hint">The middle slice has no corners, so only edges are quizzed.</p>` : ""}
    </div>
    <div class="card">
      <h4>Today</h4>
      <div class="today">
        <span><b>${today.count}</b> ${today.count === 1 ? "drill" : "drills"}</span>
        <span><b>${acc}</b> accuracy</span>
        <span><b>${secs(today.avgMemoMs)}</b> avg memo</span>
      </div>
    </div>
    <div class="spacer"></div>
    <div class="actions"><button type="button" class="go" data-act="start">Start</button></div>
  </section>`);

  onActions(root, {
    scope: (b) => app.changeSettings({ scope: b.dataset.v }),
    quiz: (b) => app.changeSettings({ quiz: b.dataset.v }),
    start: () => app.start(),
    settings: () => app.go("settings"),
  });

  return {
    el: root,
    onKey(e) {
      if (e.key === "Enter" || e.key === " ") { app.start(); return true; }
      return false;
    },
  };
}
