// Progress page data: filter attempts by type, pick a metric, rolling means, best/averages. No DOM.

export const SCOPE_NAMES = { full: "Full cube", U: "Top layer", E: "Middle slice", D: "Bottom layer" };
export const KIND_NAMES = { memo: "Memo drill", trace: "Tracing" };
export const PIECES_NAMES = { any: "Any pieces", both: "Edges + corners", edges: "Edges only", corners: "Corners only" };

export const kindOf = (a) => (a.mode === "trace" ? "trace" : "memo");
export const scopeOf = (a) => a.settings?.scope ?? "full";
/** What was quizzed/traced; the middle slice has no corners, so it is always edges. */
export const piecesOf = (a) => (scopeOf(a) === "E" ? "edges" : a.settings?.quiz ?? "both");

/**
 * Metrics per kind. value(a) -> number|null; unit: "ms" (times, lower is better) or "pct" (higher is better).
 * Trace attempts are pass/fail, so their "valid" metric is 0 or 100 per attempt; its means are % valid.
 */
export const METRICS = {
  memo: [
    { id: "memoMs", name: "Memo time", unit: "ms", value: (a) => num(a.memoMs) },
    { id: "accuracy", name: "Accuracy", unit: "pct", value: (a) => (a.total ? (100 * a.correct) / a.total : null) },
    { id: "recallMs", name: "Recall time", unit: "ms", value: (a) => num(a.recallMs) },
  ],
  trace: [
    { id: "memoMs", name: "Trace time", unit: "ms", value: (a) => num(a.memoMs) },
    { id: "valid", name: "Valid", unit: "pct", value: (a) => (a.success ? 100 : 0) },
  ],
};
const num = (x) => (Number.isFinite(x) ? x : null);

export const metricFor = (kind, id) => METRICS[kind].find((m) => m.id === id) ?? METRICS[kind][0];

/** Type filter value: "memo" | "trace" | "memo:U" | "trace:full" … */
export function parseType(type) {
  const [kind, scope = "all"] = String(type).split(":");
  return { kind: kind === "trace" ? "trace" : "memo", scope };
}

/**
 * The dropdown options: one group per kind, "all" plus each scope that actually has attempts.
 * @returns {{kind, label, options:{value,label,count}[]}[]}
 */
export function typeOptions(attempts) {
  return ["memo", "trace"].map((kind) => {
    const mine = attempts.filter((a) => kindOf(a) === kind);
    const scopes = Object.keys(SCOPE_NAMES).filter((s) => mine.some((a) => scopeOf(a) === s));
    return {
      kind, label: KIND_NAMES[kind],
      options: [
        { value: kind, label: `${KIND_NAMES[kind]} · all`, count: mine.length },
        ...scopes.map((s) => ({ value: `${kind}:${s}`, label: `${KIND_NAMES[kind]} · ${SCOPE_NAMES[s]}`, count: mine.filter((a) => scopeOf(a) === s).length })),
      ],
    };
  });
}

/** Attempts matching the filters, oldest first. */
export function filterAttempts(attempts, { type = "memo", pieces = "any" } = {}) {
  const { kind, scope } = parseType(type);
  return attempts
    .filter((a) => kindOf(a) === kind && (scope === "all" || scopeOf(a) === scope) && (pieces === "any" || piecesOf(a) === pieces))
    .sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));
}

/** Mean of the last n values ending at each index (null until n values exist; nulls are skipped). */
export function rollingMean(values, n) {
  return values.map((_, i) => {
    if (i < n - 1) return null;
    const win = values.slice(i - n + 1, i + 1).filter((v) => v != null);
    return win.length ? win.reduce((s, v) => s + v, 0) / win.length : null;
  });
}

const mean = (xs) => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null);

/**
 * Chart series + headline numbers for one metric over filtered attempts.
 * @returns {{points:{a, i, v, avg}[], count, best, last5, last12, window}}
 */
export function series(list, metric, window = 5) {
  const vals = list.map((a) => metric.value(a));
  const avg = rollingMean(vals, window);
  const points = list.map((a, i) => ({ a, i, v: vals[i], avg: avg[i] }));
  const present = vals.filter((v) => v != null);
  const better = metric.unit === "ms" ? Math.min : Math.max;
  const lastN = (n) => (present.length >= n ? mean(present.slice(-n)) : null);
  return {
    points, window, count: list.length,
    // "Best" of a pass/fail metric means nothing; leave it out there.
    best: present.length && metric.id !== "valid" ? better(...present) : null,
    last5: lastN(5), last12: lastN(12),
  };
}

const TIME_STEPS_S = [1, 2, 5, 10, 15, 20, 30, 60, 90, 120, 180, 300, 600];
/** Time axis (ms): steps that read well on a clock (10s, 15s, 30s, 1:00 …), 0 up to >= max. */
export function timeTicks(maxMs, target = 4) {
  const raw = maxMs / 1000 / target;
  const step = (TIME_STEPS_S.find((s) => s >= raw) ?? Math.ceil(raw / 600) * 600) * 1000;
  const ticks = [0];
  while (ticks[ticks.length - 1] < maxMs) ticks.push(ticks[ticks.length - 1] + step);
  return ticks.length > 1 ? ticks : [0, step];
}

/** Round axis maximum and ticks: 0, step, 2·step … >= max. */
export function niceTicks(max, target = 4) {
  if (!(max > 0)) return [0, 1];
  const raw = max / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const ticks = [];
  for (let t = 0; t < max + step * 1e-9; t += step) ticks.push(+t.toFixed(10));
  if (ticks[ticks.length - 1] < max) ticks.push(+(ticks[ticks.length - 1] + step).toFixed(10));
  return ticks;
}
