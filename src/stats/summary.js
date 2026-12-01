// Aggregates over stored attempts. No DOM. (M3/M4: "today" only; M5 adds averages/streaks.)

/** Local calendar day key, e.g. "2026-11-28". */
export function dayKey(date) {
  const d = new Date(date);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Today's count, accuracy (sum correct / sum total) and mean memo time, for one mode
 * (attempts without a mode are memo attempts). In trace mode, memo time is tracing time.
 * @returns {{count:number, accuracy:number|null, avgMemoMs:number|null}}
 */
export function todaySummary(attempts, now = new Date(), mode = "memo") {
  const today = dayKey(now);
  const list = attempts.filter((a) => dayKey(a.ts) === today && (a.mode ?? "memo") === mode);
  if (!list.length) return { count: 0, accuracy: null, avgMemoMs: null };
  // Trace attempts are pass/fail (any valid answer), so accuracy there is the share that solved.
  const correct = mode === "trace" ? list.filter((a) => a.success).length : list.reduce((s, a) => s + a.correct, 0);
  const total = mode === "trace" ? list.length : list.reduce((s, a) => s + a.total, 0);
  const memo = list.reduce((s, a) => s + (a.memoMs || 0), 0);
  return {
    count: list.length,
    accuracy: total ? correct / total : null,
    avgMemoMs: memo / list.length,
  };
}
