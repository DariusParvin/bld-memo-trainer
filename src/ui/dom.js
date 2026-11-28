// Tiny DOM helpers shared by the screens.

/** Element from an HTML string (single root). */
export function el(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

/**
 * Delegate clicks on [data-act] elements to handlers[act](target, event).
 * Blurs the button afterwards so a later Enter/Space keypress doesn't re-activate it.
 */
export function onActions(root, handlers) {
  root.addEventListener("click", (e) => {
    const t = e.target.closest("[data-act]");
    if (!t || !root.contains(t)) return;
    const fn = handlers[t.dataset.act];
    if (!fn) return;
    e.preventDefault();
    t.blur?.();
    fn(t, e);
  });
}

/** Top bar used by drill screens: left pill, centre content, right pill. */
export const bar = (left, centre, right) =>
  `<header class="bar"><div class="bar-l">${left}</div><div class="bar-c">${centre}</div><div class="bar-r">${right}</div></header>`;

export const closeBtn = `<button type="button" class="pill icon" data-act="home" aria-label="Back to home (Esc)">✕</button>`;
