// Progress: every attempt (filterable), a chart of one metric with a rolling mean, headline numbers.
import { el, onActions, bar } from "../dom.js";
import { secs } from "../format.js";
import { esc } from "../components/account.js";
import { drawLineChart } from "../components/linechart.js";
import {
  METRICS, PIECES_NAMES, SCOPE_NAMES, KIND_NAMES, typeOptions, filterAttempts, metricFor, parseType, series,
  kindOf, scopeOf, piecesOf,
} from "../../stats/progress.js";

const WINDOW = 5;
const PAGE = 50;
// Filters survive leaving and coming back (not across reloads).
let view = null;

const pct = (v) => `${Math.round(v)}%`;
const fmtFor = (unit) => (unit === "ms" ? (v) => secs(v) : pct);
const when = (a, withYear = false) => new Date(a.ts).toLocaleString(undefined,
  { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), hour: "2-digit", minute: "2-digit" });

function option(o, sel) {
  return `<option value="${esc(o.value)}" ${o.value === sel ? "selected" : ""}>${esc(o.label)}${o.count != null ? ` (${o.count})` : ""}</option>`;
}

export function renderProgress(app) {
  const all = app.store.loadAttempts();
  if (!view) view = { type: app.session.settings.mode === "trace" ? "trace" : "memo", pieces: "any", metric: "memoMs", shown: PAGE };
  const groups = typeOptions(all);
  const { kind } = parseType(view.type);
  const metric = metricFor(kind, view.metric);
  const list = filterAttempts(all, view);
  const s = series(list, metric, WINDOW);
  const fmt = fmtFor(metric.unit);
  const val = (v) => (v == null ? "–" : fmt(v));

  const tiles = [
    ["Attempts", String(s.count)],
    ...(s.best != null ? [["Best", val(s.best)]] : []),
    ["Avg of 5", val(s.last5)],
    ["Avg of 12", val(s.last12)],
  ];

  const newestFirst = list.slice().reverse();
  const rows = newestFirst.slice(0, view.shown).map((a) => rowHTML(a)).join("");

  const root = el(`<section class="screen progress">
    ${bar(`<button type="button" class="pill" data-act="home" aria-label="Back (Esc)">‹ Back</button>`,
      `<span class="t sub">Progress</span>`, `<span class="pill ghost" aria-hidden="true"></span>`)}
    <div class="filters">
      <label class="f-type"><span>Attempts</span>
        <select data-f="type">${groups.map((g) => `<optgroup label="${esc(g.label)}">${g.options.map((o) => option(o, view.type)).join("")}</optgroup>`).join("")}</select></label>
      <label><span>Pieces</span>
        <select data-f="pieces">${Object.entries(PIECES_NAMES).map(([v, l]) => option({ value: v, label: l }, view.pieces)).join("")}</select></label>
      <label><span>Chart</span>
        <select data-f="metric">${METRICS[kind].map((m) => option({ value: m.id, label: m.name }, metric.id)).join("")}</select></label>
    </div>
    <div class="tiles">${tiles.map(([l, v]) => `<div class="tile"><span>${l}</span><b>${v}</b></div>`).join("")}</div>
    <div class="card chart-card">
      <h4>${esc(metric.name)} per attempt</h4>
      ${s.count ? `<div class="legend" aria-hidden="true"><span><i class="k-dot ok"></i>${kind === "trace" ? "Valid" : "Success"}</span><span><i class="k-dot miss"></i>${kind === "trace" ? "Not valid" : "Missed"}</span>${s.count >= WINDOW ? `<span><i class="k-line"></i>Average of ${WINDOW}</span>` : ""}</div>
      <div class="chart-host"></div>
      <p class="hint">Oldest on the left. ${metric.unit === "ms" ? "Lower is better." : "Higher is better."} Tap or drag across the chart to read an attempt.${s.count < WINDOW ? ` The average-of-${WINDOW} line appears after ${WINDOW} attempts.` : ""}</p>`
      : `<p class="muted">No attempts match these filters yet.</p>`}
    </div>
    <div class="card history">
      <h4>History${s.count ? ` · ${s.count}` : ""}</h4>
      ${s.count ? `<ul class="hist">${rows}</ul>` : `<p class="muted">Nothing here yet. Finished drills appear here.</p>`}
      ${newestFirst.length > view.shown ? `<button type="button" class="go secondary more" data-act="more">Show ${Math.min(PAGE, newestFirst.length - view.shown)} more</button>` : ""}
    </div>
  </section>`);

  root.addEventListener("change", (e) => {
    const f = e.target.dataset.f;
    if (!f) return;
    view[f] = e.target.value;
    view.shown = PAGE;
    if (f === "type") view.metric = metricFor(parseType(view.type).kind, view.metric).id;
    app.go("progress");
  });
  onActions(root, {
    home: () => app.go("home"),
    more: () => { view.shown += PAGE; app.go("progress"); },
    row: (b) => {
      const li = b.closest("li");
      const open = li.classList.toggle("open");
      b.setAttribute("aria-expanded", String(open));
    },
  });

  // Draw once in the document (needs a width), and again if the width changes.
  const host = root.querySelector(".chart-host");
  let ro = null;
  if (host) {
    const draw = () => drawLineChart(host, {
      points: s.points, window: WINDOW, unit: metric.unit, fmt,
      date: (a) => when(a), name: metric.name,
      result: (a) => (kind === "trace" ? (a.success ? "✓ Valid" : "✕ Not valid")
        : `${a.success ? "✓" : "✕"} ${a.correct}/${a.total} correct`),
    });
    let w = 0;
    ro = new ResizeObserver(() => { if (host.clientWidth && host.clientWidth !== w) { w = host.clientWidth; draw(); } });
    ro.observe(host);
  }
  return { el: root, destroy() { ro?.disconnect(); } };
}

function rowHTML(a) {
  const k = kindOf(a);
  const trace = k === "trace";
  const label = `${KIND_NAMES[k]} · ${SCOPE_NAMES[scopeOf(a)] ?? scopeOf(a)} · ${PIECES_NAMES[piecesOf(a)].replace(" only", "")}`;
  const score = trace ? (a.success ? "Valid" : "Not valid") : `${a.correct}/${a.total}`;
  const sections = Object.keys(a.memo ?? {});
  const detail = sections.map((sec) => `<div class="d-sec"><span class="sec-tag" data-sec="${esc(sec)}">${esc(sec)}</span>
      <div class="d-line"><span>${trace ? "App’s trace" : "Memo"}</span><code>${esc(a.memo[sec] || "–")}</code></div>
      <div class="d-line"><span>${trace ? "Your letters" : "Recall"}</span><code>${esc(a.recall?.[sec] || "–")}</code></div></div>`).join("");
  return `<li>
    <button type="button" class="h-row" data-act="row" aria-expanded="false">
      <span class="h-main"><b>${esc(when(a))}</b><small>${esc(label)}</small></span>
      <span class="h-nums"><b>${secs(a.memoMs)}</b><small>${esc(score)}</small></span>
      <span class="h-mark ${a.success ? "ok" : "bad"}" aria-label="${a.success ? "success" : "not a success"}">${a.success ? "✓" : "✕"}</span>
    </button>
    <div class="h-detail">
      ${detail}
      <p class="hint">${trace ? "Trace" : "Memo"} ${secs(a.memoMs)}${a.recallMs != null ? ` · ${trace ? "typing" : "recall"} ${secs(a.recallMs)}` : ""}${a.scramble ? ` · scramble: <code>${esc(a.scramble)}</code>` : ""}</p>
    </div>
  </li>`;
}
