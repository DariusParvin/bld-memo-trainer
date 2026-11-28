// Recall scoring (spec §6): edit-distance alignment with adjacent transpositions
// (optimal string alignment / restricted Damerau-Levenshtein). No DOM.

/**
 * Align recall to expected.
 * @returns {{type:"match"|"sub"|"del"|"ins"|"swap", exp?:string, got?:string, i?:number, j?:number}[]}
 *   i = index in expected, j = index in recall (for swap: first of the two).
 */
export function align(expected, recall) {
  const a = [...expected], b = [...recall];
  const n = a.length, m = b.length;
  const d = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 0; i <= n; i++) d[i][0] = i;
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] && a[i - 1] !== a[i - 2]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  // Backtrace, preferring match > swap > substitution > deletion > insertion.
  const ops = [];
  let i = n, j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1] && d[i][j] === d[i - 1][j - 1]) {
      ops.push({ type: "match", exp: a[i - 1], got: b[j - 1], i: i - 1, j: j - 1 }); i--; j--;
    } else if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] && a[i - 1] !== a[i - 2] &&
               d[i][j] === d[i - 2][j - 2] + 1) {
      ops.push({ type: "swap", exp: a[i - 2] + a[i - 1], got: b[j - 2] + b[j - 1], i: i - 2, j: j - 2 }); i -= 2; j -= 2;
    } else if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + 1) {
      ops.push({ type: "sub", exp: a[i - 1], got: b[j - 1], i: i - 1, j: j - 1 }); i--; j--;
    } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) {
      ops.push({ type: "del", exp: a[i - 1], i: i - 1 }); i--;
    } else {
      ops.push({ type: "ins", got: b[j - 1], j: j - 1 }); j--;
    }
  }
  return ops.reverse();
}

export function describeOp(op) {
  switch (op.type) {
    case "swap": return `Swapped ${op.exp[0]} and ${op.exp[1]}`;
    case "sub": return `Wrote ${op.got} instead of ${op.exp}`;
    case "del": return `Missed ${op.exp}`;
    case "ins": return `Extra ${op.got}`;
    default: return null;
  }
}

/**
 * Score one section.
 * @param {string} expected e.g. "ALJFWT"
 * @param {string} recall
 * @returns {{correct:number,total:number,extra:number,success:boolean,ops:object[],
 *            recallOk:boolean[],mistakes:string[]}}
 *   recallOk[j] = recall letter j was matched in place (false -> outline as wrong).
 */
export function scoreSection(expected, recall) {
  const ops = align(expected, recall);
  const recallOk = new Array([...recall].length).fill(false);
  let correct = 0, extra = 0;
  for (const op of ops) {
    if (op.type === "match") { correct++; recallOk[op.j] = true; }
    if (op.type === "ins") extra++;
  }
  const total = [...expected].length;
  return {
    correct, total, extra,
    success: correct === total && extra === 0,
    ops, recallOk,
    mistakes: ops.map(describeOp).filter(Boolean),
  };
}

/**
 * Score a whole attempt: sections scored separately, then summed.
 * @param {Record<string,string>} memo   e.g. { edges: "...", corners: "..." }
 * @param {Record<string,string>} recall same keys
 */
export function scoreAttempt(memo, recall) {
  const sections = {};
  let correct = 0, total = 0, extra = 0;
  for (const key of Object.keys(memo)) {
    const s = scoreSection(memo[key] ?? "", recall[key] ?? "");
    sections[key] = s;
    correct += s.correct; total += s.total; extra += s.extra;
  }
  return {
    sections, correct, total, extra,
    accuracy: total === 0 ? 1 : correct / total,
    success: correct === total && extra === 0,
  };
}
