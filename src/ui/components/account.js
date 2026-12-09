// Account UI: the home-bar pill and the Settings "Account" card. Reads app.account (main.js).

/** Escape text from outside (Google profile name / email, server errors) for innerHTML. */
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const initial = (u) => esc((u.name || u.email || "?").trim().charAt(0).toUpperCase());

const avatar = (u) => `<span class="avatar" aria-hidden="true">${u.avatar
  ? `<img src="${esc(u.avatar)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}<b>${initial(u)}</b></span>`;

/** Home top bar: "Sign in" when signed out, the avatar when signed in, nothing until ready. */
export function accountPill(account) {
  if (!account.ready) return "";
  if (!account.user) return `<button type="button" class="pill" data-act="signin">Sign in</button>`;
  const dot = account.sync?.status === "error" ? `<i class="sync-dot bad"></i>` : "";
  return `<button type="button" class="pill acct" data-act="settings" aria-label="Account: ${esc(account.user.name)}">${avatar(account.user)}${dot}</button>`;
}

const STATUS = {
  syncing: () => "Syncing…",
  synced: (st) => `Synced${st.added ? ` · ${st.added} attempt${st.added === 1 ? "" : "s"} downloaded` : ""}`,
  error: (st) => `Couldn’t sync: ${esc(st.error)}`,
  off: () => "",
};

/** Settings card. Actions: signin, signout, resync. */
export function accountCard(account) {
  const err = account.error ? `<p class="hint bad-text">Sign-in failed: ${esc(account.error)}</p>` : "";
  if (!account.ready) {
    return `<div class="card account"><h4>Account</h4>
      <p class="hint">Accounts need a connection. Your history is saved on this device either way.</p>${err}</div>`;
  }
  if (!account.user) {
    return `<div class="card account"><h4>Account</h4>
      <button type="button" class="go secondary google" data-act="signin">${G} Sign in with Google</button>
      <p class="hint">Optional. Keeps your history and settings in the cloud and on every device you sign in on. What’s already on this device is added to your account.</p>${err}</div>`;
  }
  const u = account.user, st = account.sync ?? { status: "syncing" };
  return `<div class="card account"><h4>Account</h4>
    <div class="who">${avatar(u)}<div><b>${esc(u.name)}</b>${u.email && u.email !== u.name ? `<small>${esc(u.email)}</small>` : ""}</div></div>
    <p class="hint sync-${st.status}">${STATUS[st.status](st)}${st.status === "error" ? ` <button type="button" class="link" data-act="resync">Retry</button>` : ""}</p>
    <button type="button" class="go secondary" data-act="signout">Sign out</button>
    <p class="hint">Signing out keeps this device’s history.</p>${err}</div>`;
}

const G = `<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.4 0 24 0 14.6 0 6.6 5.4 2.7 13.2l8 6.2C12.6 13.6 17.9 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/><path fill="#FBBC05" d="M10.7 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-8-6.2C1 16.6 0 20.2 0 24s1 7.4 2.7 10.8l8-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.1 0-11.4-4.1-13.3-9.7l-8 6.2C6.6 42.6 14.6 48 24 48z"/></svg>`;
