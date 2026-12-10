// Progress chart: one dot per attempt (de-emphasised) + a rolling-mean line (accent), one y-axis,
// crosshair + tooltip that snaps to the nearest attempt (pointer, touch drag, or ← → when focused).
import { timeTicks } from "../../stats/progress.js";

const NS = "http://www.w3.org/2000/svg";
const H = 220, M = { l: 44, r: 14, t: 12, b: 30 };

/**
 * @param {HTMLElement} host  empty element to draw into (its width is used)
 * @param {{points:{i,v,avg,a}[], window:number, unit:"ms"|"pct", fmt:(v)=>string,
 *          date:(a)=>string, name:string}} cfg
 * @returns {{destroy:()=>void}}
 */
export function drawLineChart(host, cfg) {
  const { points, unit, fmt, date, name, window } = cfg;
  const result = cfg.result ?? ((a) => (a.success ? "✓ Success" : "✕ Missed"));
  const W = Math.max(260, host.clientWidth || 330);
  const pw = W - M.l - M.r, ph = H - M.t - M.b;
  const n = points.length;
  const vals = points.flatMap((p) => [p.v, p.avg]).filter((v) => v != null);
  const ticks = unit === "pct" ? [0, 25, 50, 75, 100] : timeTicks(Math.max(...vals, 1));
  const top = ticks[ticks.length - 1];
  // One label style per axis: seconds below 100s, m:ss once the axis reaches it.
  const tick = unit === "pct" ? (v) => `${v}%`
    : top < 100000 ? (v) => `${v / 1000}s`
    : (v) => `${Math.floor(v / 60000)}:${String(Math.round((v % 60000) / 1000)).padStart(2, "0")}`;
  const x = (i) => M.l + (n === 1 ? pw / 2 : (i / (n - 1)) * pw);
  const y = (v) => M.t + ph - (v / top) * ph;
  const r = n <= 60 ? 4 : n <= 150 ? 3 : 2;

  const grid = ticks.map((t) => `<line class="grid" x1="${M.l}" x2="${W - M.r}" y1="${y(t)}" y2="${y(t)}"/>
    <text class="ax" x="${M.l - 6}" y="${y(t) + 4}" text-anchor="end">${tick(t)}</text>`).join("");
  const dots = points.filter((p) => p.v != null)
    .map((p) => `<circle class="dot ${p.a.success ? "ok" : "miss"}" cx="${x(p.i)}" cy="${y(p.v)}" r="${r}"/>`).join("");
  let d = "";
  points.forEach((p) => { if (p.avg != null) d += `${d ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.avg).toFixed(1)}`; });
  // x-axis: first and last attempt numbers, plus the middle when there's room
  const xt = n === 1 ? [0] : n < 3 ? [0, n - 1] : [0, Math.round((n - 1) / 2), n - 1];
  const xlabels = xt.map((i, k) => `<text class="ax" x="${x(i)}" y="${H - 10}" text-anchor="${n === 1 ? "middle" : k === 0 ? "start" : k === xt.length - 1 ? "end" : "middle"}">#${i + 1}</text>`).join("");

  host.innerHTML = `<div class="lc" style="position:relative">
    <svg class="lc-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" tabindex="0"
      aria-label="${name}, ${n} attempts. Use the arrow keys to read each attempt.">
      ${grid}
      <line class="base" x1="${M.l}" x2="${W - M.r}" y1="${y(0)}" y2="${y(0)}"/>
      ${xlabels}
      <g class="dots">${dots}</g>
      ${d ? `<path class="avg" d="${d}"/>` : ""}
      <line class="xhair" y1="${M.t}" y2="${M.t + ph}" visibility="hidden"/>
      <circle class="hl-dot" r="${Math.max(r, 4) + 1}" visibility="hidden"/>
      <circle class="hl-avg" r="4" visibility="hidden"/>
      <rect class="hit" x="${M.l - 10}" y="0" width="${pw + 20}" height="${H}" fill="transparent"/>
    </svg>
    <div class="lc-tip" role="status" hidden></div>
  </div>`;

  const svg = host.querySelector("svg");
  const xhair = svg.querySelector(".xhair"), hl = svg.querySelector(".hl-dot"), hla = svg.querySelector(".hl-avg");
  const tip = host.querySelector(".lc-tip");
  let cur = -1;

  const show = (i) => {
    if (i < 0 || i >= n) return;
    cur = i;
    const p = points[i], px = x(i);
    xhair.setAttribute("x1", px); xhair.setAttribute("x2", px); xhair.setAttribute("visibility", "visible");
    if (p.v != null) {
      hl.setAttribute("cx", px); hl.setAttribute("cy", y(p.v)); hl.setAttribute("visibility", "visible");
      hl.setAttribute("class", `hl-dot ${p.a.success ? "ok" : "miss"}`);
    }
    else hl.setAttribute("visibility", "hidden");
    if (p.avg != null) { hla.setAttribute("cx", px); hla.setAttribute("cy", y(p.avg)); hla.setAttribute("visibility", "visible"); }
    else hla.setAttribute("visibility", "hidden");
    // Values lead, labels follow; text only via textContent.
    tip.replaceChildren();
    const row = (cls, value, label) => {
      const r = document.createElement("div"); r.className = cls;
      const b = document.createElement("b"); b.textContent = value;
      const s = document.createElement("span"); s.textContent = label;
      r.append(b, s); tip.append(r);
    };
    row("t-v", p.v == null ? "–" : fmt(p.v), name);
    if (p.avg != null) row("t-avg", fmt(p.avg), `avg of ${window}`);
    const meta = document.createElement("div"); meta.className = "t-meta";
    meta.textContent = `#${i + 1} · ${date(p.a)}`;
    const res = document.createElement("div");
    res.className = `t-res ${p.a.success ? "ok" : "miss"}`;
    res.textContent = result(p.a);
    tip.append(res, meta);
    tip.hidden = false;
    // Inside the plot, beside the crosshair (flips to the left past the middle), so it never covers the title.
    const tw = tip.offsetWidth;
    tip.style.left = `${px < W / 2 ? Math.min(px + 12, W - tw) : Math.max(px - 12 - tw, 0)}px`;
  };
  const hide = () => { cur = -1; tip.hidden = true; [xhair, hl, hla].forEach((e) => e.setAttribute("visibility", "hidden")); };
  const nearest = (clientX) => {
    const b = svg.getBoundingClientRect();
    const px = (clientX - b.left) * (W / b.width);
    return n === 1 ? 0 : Math.max(0, Math.min(n - 1, Math.round(((px - M.l) / pw) * (n - 1))));
  };

  const hit = svg.querySelector(".hit");
  hit.addEventListener("pointermove", (e) => show(nearest(e.clientX)));
  hit.addEventListener("pointerdown", (e) => show(nearest(e.clientX)));
  hit.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") hide(); });
  svg.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault(); e.stopPropagation();
      show(cur < 0 ? n - 1 : cur + (e.key === "ArrowRight" ? 1 : -1));
    }
  });
  svg.addEventListener("blur", hide);
  return { destroy() { host.replaceChildren(); } };
}
