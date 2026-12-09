// App bootstrap: wires the session (pure logic), storage, scrambler and screens together.
import { createSession } from "./drill/session.js";
import { createStore } from "./stats/store.js";
import { createScrambler } from "./scramble/scrambler.js";
import { renderHome } from "./ui/screens/home.js";
import { renderMemo } from "./ui/screens/memo.js";
import { renderRecall } from "./ui/screens/recall.js";
import { renderResult } from "./ui/screens/result.js";
import { renderDelay } from "./ui/screens/delay.js";
import { renderSettings } from "./ui/screens/settings.js";
import { renderTrace } from "./ui/screens/trace.js";
import { renderTraceResult } from "./ui/screens/traceResult.js";
import { renderProgress } from "./ui/screens/progress.js";
import { introDialog } from "./ui/components/intro.js";
import { createSync } from "./sync/sync.js";

const SCREENS = {
  home: renderHome,
  memo: renderMemo,
  recall: renderRecall,
  result: renderResult,
  delay: renderDelay,
  settings: renderSettings,
  trace: renderTrace,
  traceResult: renderTraceResult,
  progress: renderProgress,
};

const store = createStore();
const scrambler = createScrambler();
const now = () => performance.now();

let current = null;       // { el, tick?, onKey?, onScramble?, destroy? }
let view = null;          // screen name currently shown
const appEl = document.getElementById("app");

// ---- scramble: computed in the background for every drill; the memo never waits on it ----
function attachScramble(drill) {
  scrambler.scramble(drill.state).then(
    (scr) => { drill.scramble = scr; drill.scrambleStatus = "ready"; },
    (err) => { console.warn("scramble unavailable:", err?.message ?? err); drill.scrambleStatus = "unavailable"; },
  ).then(() => {
    if (drill.attemptId && drill.scrambleStatus === "ready") {
      store.updateAttempt(drill.attemptId, { scramble: drill.scramble });
      const a = store.loadAttempts().find((x) => x.id === drill.attemptId);
      if (a) cloudSync?.pushAttempt(a);
    }
    if (session.state.drill === drill) current?.onScramble?.();
  });
}

const session = createSession({
  settings: store.loadSettings(),
  clock: now,
  onDrillGenerated: attachScramble,
});

// ---- wake lock during memo (feature-detected) ----
let wakeLock = null;
async function holdWakeLock(on) {
  try {
    if (on && !wakeLock && "wakeLock" in navigator && document.visibilityState === "visible") {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      const w = wakeLock; wakeLock = null; await w.release();
    }
  } catch { wakeLock = null; /* denied or unsupported: ignore */ }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && session.phase === "memo") holdWakeLock(true); // memo or trace
});

// ---- rendering ----
function show(name) {
  current?.destroy?.();
  const sameView = name === view;
  view = name;
  current = SCREENS[name](app);
  appEl.replaceChildren(current.el);
  appEl.dataset.view = name;
  // Re-rendering the same screen (e.g. toggling a setting) keeps the scroll position.
  if (!sameView) window.scrollTo(0, 0);
  holdWakeLock(name === "memo" || name === "trace");
}
// Trace-mode drills use their own memo and result screens; delay and recall are shared.
const SCREEN_IN_TRACE = { memo: "trace", result: "traceResult" };
const screenFor = (phase) =>
  (session.state.drill?.mode === "trace" && SCREEN_IN_TRACE[phase]) || phase;
const sync = () => show(screenFor(session.phase));

// ---- account + cloud sync (optional; the app works fully signed out) ----
const account = {
  ready: false,       // the auth library loaded
  user: null,         // { id, email, name, avatar }
  error: null,        // sign-in error to show once
  sync: null,         // sync.state once created
  signIn: () => cloud?.signIn().catch((e) => accountError(e.message)),
  signOut: () => cloud?.signOut().catch((e) => accountError(e.message)),
  resync: () => cloudSync?.resync(),
};
let cloud = null;
let cloudSync = null;
const refreshIfAccountShown = () => { if (view === "home" || view === "settings") show(view); };
function accountError(msg) { account.error = msg; refreshIfAccountShown(); }

import("./sync/supabase.js").then(({ createCloud }) => createCloud({
  onUser(user) {
    account.user = user;
    // onUser is deferred (setTimeout), so `cloudSync` below already exists; guard anyway.
    if (cloudSync) { if (user) cloudSync.signedIn(user); else cloudSync.signedOut(); }
    refreshIfAccountShown();
  },
  onError: accountError,
})).then((c) => {
  cloud = c;
  cloudSync = createSync({
    store,
    backend: c.backend,
    applySettings: (s) => { session.setSettings(s); },
    onChange: (st) => {
      account.sync = st;
      refreshIfAccountShown();
      if (view === "progress" && st.status === "synced" && st.added) show(view); // new attempts arrived
    },
  });
  account.sync = cloudSync.state;
  account.ready = true;
  if (account.user) cloudSync.signedIn(account.user);
  refreshIfAccountShown();
}).catch((err) => console.warn("accounts unavailable:", err?.message ?? err));

const app = {
  session, store, account,
  go: (name) => show(name),
  changeSettings(patch) {
    session.setSettings(patch);
    store.saveSettings(session.settings);
    cloudSync?.pushSettings();
    show(view);
  },
  start() {
    if (intro) return;
    if (!store.introSeen()) { openIntro(); return; }
    session.start(); sync();
  },
  next() { session.next(); sync(); },
  endMemo() { session.endMemo(); sync(); },
  skipDelay() { session.skipDelay(); sync(); },
  check() {
    const attempt = session.check();
    if (!attempt) return;
    store.addAttempt(attempt);
    cloudSync?.pushAttempt(attempt);
    if (session.state.drill.scrambleStatus === "pending") session.state.drill.attemptId = attempt.id;
    sync();
  },
  home() { session.home(); show("home"); },
};

// ---- one-time popup before the first drill ----
let intro = null;
function openIntro() {
  const close = () => { store.markIntroSeen(); intro.el.remove(); intro = null; };
  intro = introDialog(session.settings, {
    ok: () => { close(); app.start(); },
    settings: () => { close(); show("settings"); },
  });
  document.body.append(intro.el);
}

// ---- clock: recall delay expiry and on-screen timers ----
function frame() {
  if (session.tick()) sync();
  else current?.tick?.();
  requestAnimationFrame(frame);
}

// ---- keyboard ----
document.addEventListener("keydown", (e) => {
  if (e.repeat && e.key !== "Backspace") return;
  if (intro) {
    if (e.key === "Escape") { store.markIntroSeen(); intro.el.remove(); intro = null; }
    else if (intro.onKey(e)) e.preventDefault();
    return;
  }
  if (e.key === "Escape") {
    e.preventDefault();
    if (view !== "home") app.home();
    return;
  }
  if (current?.onKey?.(e)) e.preventDefault();
});

// ---- boot ----
scrambler.warmUp().catch(() => {});
session.prepare(); // first drill + its scramble start computing before Start is tapped
sync();
requestAnimationFrame(frame);
