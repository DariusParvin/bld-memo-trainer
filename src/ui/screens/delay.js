// Recall delay: a big countdown between memo and recall (simulates execution), skippable.
import { el, onActions, bar, closeBtn } from "../dom.js";
import { countdown } from "../format.js";

export function renderDelay(app) {
  const { session } = app;
  const total = session.settings.recallDelayS * 1000;
  const root = el(`<section class="screen delay">
    ${bar(closeBtn, `<span class="t sub">Hold it…</span>`, `<span class="pill ghost" aria-hidden="true"></span>`)}
    <div class="spacer"></div>
    <div class="countdown">
      <div class="dial" style="--p:100"><span class="big" aria-live="off">0:00</span></div>
      <p class="muted">Recall starts when the countdown ends.<br>Keep your memo in mind.</p>
    </div>
    <div class="spacer"></div>
    <div class="actions"><button type="button" class="go secondary" data-act="skip">Skip to recall</button></div>
  </section>`);

  const big = root.querySelector(".big"), dial = root.querySelector(".dial");
  const update = () => {
    const ms = session.delayRemaining();
    big.textContent = countdown(ms);
    dial.style.setProperty("--p", total ? ((ms / total) * 100).toFixed(2) : 0);
  };
  update();

  onActions(root, { home: () => app.home(), skip: () => app.skipDelay() });
  return {
    el: root,
    tick: update,
    onKey(e) {
      if (e.key === " " || e.key === "Enter") { app.skipDelay(); return true; }
      return false;
    },
  };
}
