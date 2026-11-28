// Time formatting helpers.

/** 14234 -> "0:14.2" */
export function clock(ms) {
  const tenths = Math.floor(ms / 100);
  const m = Math.floor(tenths / 600), s = Math.floor((tenths % 600) / 10), t = tenths % 10;
  return `${m}:${String(s).padStart(2, "0")}.${t}`;
}

/** Countdown display, rounded up to whole seconds: 14001 -> "0:15" */
export function countdown(ms) {
  const total = Math.ceil(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** 22800 -> "22.8s"; >= 100 s -> "1:42" */
export function secs(ms) {
  if (ms == null) return "–";
  return ms < 100000 ? `${(ms / 1000).toFixed(1)}s` : countdown(ms);
}

export const plural = (n, word, many = word + "s") => `${n} ${n === 1 ? word : many}`;
