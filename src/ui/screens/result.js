// Result: score ring, times, mistakes in plain English, your recall vs expected, cube net, scramble.
import { el, onActions, bar, closeBtn } from "../dom.js";
import { secs, plural } from "../format.js";
import { sequence, kindOf, displayOf } from "../components/sticker.js";
import { netHTML, mistakeFacelets } from "../components/net.js";
import { scrambleText, sectionTitle } from "./memo.js";

const TITLES = { edges: "Edges", corners: "Corners" };

function headline(score) {
  if (score.success) return "Perfect";
  const n = { swap: 0, sub: 0, del: 0, ins: 0 };
  for (const sec of Object.values(score.sections)) for (const op of sec.ops) if (op.type in n) n[op.type]++;
  const parts = [];
  if (n.swap) parts.push(plural(n.swap, "swap"));
  if (n.sub) parts.push(`${n.sub} wrong`);
  if (n.del) parts.push(`${n.del} missed`);
  if (n.ins) parts.push(`${n.ins} extra`);
  return parts.join(" · ");
}

export function renderResult(app) {
  const { session } = app;
  const s = session.settings;
  const { drill, result } = session.state;
  const { score, attempt } = result;
  const pct = score.total ? Math.round((score.correct / score.total) * 100) : 100;
  const multi = drill.recallSections.length > 1;
  const show = displayOf(s);

  const mistakes = drill.recallSections.flatMap((k) =>
    score.sections[k].mistakes.map((m) => `<li>${multi ? `<span class="muted">${TITLES[k]}:</span> ` : ""}${m}</li>`));

  const recallRows = drill.recallSections.map((k) => {
    const sec = score.sections[k];
    const letters = [...attempt.recall[k]];
    const body = letters.length
      ? sequence(letters, { ...show, kind: kindOf(k), pairs: s.pairs, size: "sm", classOf: (i) => (sec.recallOk[i] ? "" : "wrong") })
      : `<p class="muted">Nothing typed</p>`;
    return `<div class="row"><h5>${TITLES[k]} · ${sec.correct} / ${sec.total}</h5>${body}</div>`;
  }).join("");

  const expectedRows = drill.recallSections.map((k) => {
    const sec = score.sections[k];
    const matched = new Set(sec.ops.filter((o) => o.type === "match").map((o) => o.i));
    const letters = drill.memo[k];
    const body = letters.length
      ? sequence(letters, { ...show, kind: kindOf(k), pairs: s.pairs, size: "sm", classOf: (i) => (matched.has(i) ? "" : "missed") })
      : `<p class="muted">Already solved</p>`;
    return `<div class="row"><h5>${sectionTitle(k, letters, drill.parity)}</h5>${body}</div>`;
  }).join("");

  const root = el(`<section class="screen result">
    ${bar(closeBtn, `<span class="t sub">Result</span>`, `<span class="pill ghost" aria-hidden="true"></span>`)}
    <div class="card">
      <div class="score">
        <div class="ring ${score.success ? "perfect" : ""}" style="--p:${pct}"><span>${score.correct}/${score.total}</span></div>
        <div class="score-text">
          <b>${headline(score)}</b>
          <span>Memo ${secs(attempt.memoMs)} · Recall ${secs(attempt.recallMs)}</span>
          <span class="muted">${pct}% accuracy</span>
        </div>
      </div>
      ${mistakes.length ? `<ul class="mistakes">${mistakes.join("")}</ul>` : ""}
    </div>
    <div class="card res"><h4>Your recall</h4>${recallRows}</div>
    <div class="card res"><h4>Expected</h4>${expectedRows}</div>
    ${score.success ? "" : `<div class="card"><h4>Where it went wrong</h4>${netHTML(mistakeFacelets(score.sections))}
      <p class="legend"><i class="sw hit"></i> missed or wrong <i class="sw warm"></i> typed instead</p></div>`}
    <div class="card"><h4>Scramble</h4><p class="scr">${scrambleText(drill)}</p></div>
    <div class="spacer"></div>
    <div class="actions sticky"><button type="button" class="go" data-act="next">Next</button></div>
  </section>`);

  onActions(root, {
    home: () => app.home(),
    next: () => app.next(),
  });

  return {
    el: root,
    onScramble() { root.querySelector(".scr").innerHTML = scrambleText(drill); },
    onKey(e) {
      if (e.key === "Enter" || e.key === " ") { app.next(); return true; }
      return false;
    },
  };
}
