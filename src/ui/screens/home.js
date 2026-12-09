// Home / setup: what to scramble (mode cards), what to quiz, today's summary, Start.
import { el, onActions } from "../dom.js";
import { secs } from "../format.js";
import { effectiveQuiz } from "../../drill/session.js";
import { todaySummary } from "../../stats/summary.js";
import { accountPill } from "../components/account.js";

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

const MODES = [
  { id: "memo", name: "Memo drill", hint: "Memorise the app’s trace, then recall it." },
  { id: "trace", name: "Trace the cube", hint: "Spin a scrambled cube, trace it yourself, type your letters. Any valid answer passes." },
];

export function renderHome(app) {
  const s = app.session.settings;
  const quiz = effectiveQuiz(s);
  const trace = s.mode === "trace";
  const today = todaySummary(app.store.loadAttempts(), new Date(), s.mode);
  const acc = today.accuracy == null ? "–" : `${Math.round(today.accuracy * 100)}%`;

  const root = el(`<section class="screen home">
    <header class="bar">
      <div class="brand">${logo}<span class="title">BLD Memo</span></div>
      <div class="bar-btns">${accountPill(app.account)}<button type="button" class="pill" data-act="settings">Settings</button></div>
    </header>
    <div class="card">
      <h4>Mode</h4>
      <div class="seg" role="radiogroup" aria-label="Mode">
        ${MODES.map((m) => `<button type="button" role="radio" aria-checked="${s.mode === m.id}" class="${s.mode === m.id ? "on" : ""}"
          data-act="mode" data-v="${m.id}">${m.name}</button>`).join("")}
      </div>
      <p class="hint">${MODES.find((m) => m.id === s.mode).hint}</p>
    </div>
    <div class="card">
      <h4>What to scramble</h4>
      <div class="modes" role="radiogroup" aria-label="Scramble scope">
        ${SCOPES.map((m) => `<button type="button" role="radio" aria-checked="${s.scope === m.id}"
            class="mode ${s.scope === m.id ? "on" : ""}" data-act="scope" data-v="${m.id}">
            ${mini(m.rows)}<b>${m.name}</b><small>${m.sub}</small></button>`).join("")}
      </div>
    </div>
    <div class="card">
      <h4>${trace ? "Trace" : "Quiz on"}</h4>
      <div class="seg" role="radiogroup" aria-label="Quiz on">
        ${QUIZ.map((q) => {
          const disabled = s.scope === "E" && q.id !== "edges";
          return `<button type="button" role="radio" aria-checked="${quiz === q.id}" class="${quiz === q.id ? "on" : ""}"
            data-act="quiz" data-v="${q.id}" ${disabled ? "disabled" : ""}>${q.name}</button>`;
        }).join("")}
      </div>
      ${s.scope === "E" ? `<p class="hint">The middle slice has no corners, so only edges are ${trace ? "traced" : "quizzed"}.</p>` : ""}
    </div>
    <div class="card">
      <div class="card-head"><h4>Today</h4><button type="button" class="link-btn" data-act="progress">Progress &amp; history ›</button></div>
      <div class="today">
        <span><b>${today.count}</b> ${trace ? (today.count === 1 ? "cube" : "cubes") : today.count === 1 ? "drill" : "drills"}</span>
        <span><b>${acc}</b> ${trace ? "valid" : "accuracy"}</span>
        <span><b>${secs(today.avgMemoMs)}</b> ${trace ? "avg trace" : "avg memo"}</span>
      </div>
    </div>
    <div class="spacer"></div>
    <div class="actions"><button type="button" class="go" data-act="start">Start</button></div>
  </section>`);

  onActions(root, {
    mode: (b) => app.changeSettings({ mode: b.dataset.v }),
    scope: (b) => app.changeSettings({ scope: b.dataset.v }),
    quiz: (b) => app.changeSettings({ quiz: b.dataset.v }),
    start: () => app.start(),
    settings: () => app.go("settings"),
    signin: () => app.account.signIn(),
    progress: () => app.go("progress"),
  });

  return {
    el: root,
    onKey(e) {
      if (e.key === "Enter" || e.key === " ") { app.start(); return true; }
      return false;
    },
  };
}
