import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore, memoryStorage } from "../src/stats/store.js";
import { createSync } from "../src/sync/sync.js";
import { DEFAULT_SETTINGS } from "../src/drill/session.js";

const attempt = (id, ts, over = {}) => ({
  id, ts,
  settings: { quiz: "both", scope: "full", colours: true, letters: false, oneAtATime: false },
  scramble: null,
  memo: { edges: "ALJF", corners: "DK" }, recall: { edges: "ALJF", corners: "DK" },
  memoMs: 20000, recallMs: 5000, correct: 6, total: 6, success: true, ...over,
});

/** In-memory stand-in for the Supabase tables of ONE user. */
function fakeBackend({ attempts = [], settings = null } = {}) {
  const rows = new Map(attempts.map((a) => [a.id, structuredClone(a)]));
  const calls = { upserted: [], fetched: [], settingsSaved: [] };
  let failNext = false;
  const maybeFail = () => { if (failNext) { failNext = false; throw new Error("offline"); } };
  return {
    rows, calls, get settings() { return settings; },
    failOnce() { failNext = true; },
    async listAttemptIds() { maybeFail(); return [...rows.values()].sort((a, b) => (a.ts < b.ts ? -1 : 1)).map((a) => a.id); },
    async getAttempts(ids) { maybeFail(); calls.fetched.push(...ids); return ids.filter((id) => rows.has(id)).map((id) => structuredClone(rows.get(id))); },
    async upsertAttempts(list) { maybeFail(); for (const a of list) { rows.set(a.id, structuredClone(a)); calls.upserted.push(a.id); } },
    async getSettings() { maybeFail(); return settings && structuredClone(settings); },
    async saveSettings(data, updatedAt) { maybeFail(); settings = { data: structuredClone(data), updatedAt }; calls.settingsSaved.push(updatedAt); },
  };
}

function setup({ local = [], backend = fakeBackend(), owner = null, localSettings = null } = {}) {
  const store = createStore(memoryStorage());
  for (const a of local) store.addAttempt(a);
  if (owner) store.setSyncOwner(owner);
  if (localSettings) store.saveSettings(localSettings.data, localSettings.at);
  const applied = [];
  const states = [];
  const sync = createSync({ store, backend, applySettings: (s) => applied.push(s), onChange: (st) => states.push(st.status) });
  return { store, backend, sync, applied, states };
}

const ME = { id: "user-1", email: "me@example.com" };
const ids = (store) => store.loadAttempts().map((a) => a.id);

test("store.mergeAttempts adds only new, valid attempts and keeps time order", () => {
  const store = createStore(memoryStorage());
  store.addAttempt(attempt("b", "2026-12-02T00:00:00.000Z"));
  const n = store.mergeAttempts([
    attempt("a", "2026-12-01T00:00:00.000Z"), attempt("b", "2026-12-02T00:00:00.000Z", { correct: 0 }),
    attempt("c", "2026-12-03T00:00:00.000Z"), { id: "junk" },
  ]);
  assert.equal(n, 2);
  assert.deepEqual(ids(store), ["a", "b", "c"]);
  assert.equal(store.loadAttempts()[1].correct, 6, "an existing attempt is not overwritten");
});

test("first sign-in: local history goes up, server history comes down", async () => {
  const backend = fakeBackend({ attempts: [attempt("srv", "2026-12-05T00:00:00.000Z")] });
  const { store, sync, states } = setup({ backend, local: [attempt("loc", "2026-12-04T00:00:00.000Z")] });
  await sync.signedIn(ME);
  assert.deepEqual(ids(store), ["loc", "srv"]);
  assert.deepEqual([...backend.rows.keys()].sort(), ["loc", "srv"]);
  assert.deepEqual(backend.calls.upserted, ["loc"]);
  assert.deepEqual(backend.calls.fetched, ["srv"], "only missing attempts are downloaded");
  assert.equal(store.syncOwner(), ME.id);
  assert.deepEqual(states, ["syncing", "synced"]);
  assert.equal(sync.state.added, 1);
});

test("a second sync with nothing new transfers no attempts", async () => {
  const backend = fakeBackend();
  const { sync } = setup({ backend, local: [attempt("x", "2026-12-04T00:00:00.000Z")] });
  await sync.signedIn(ME);
  backend.calls.upserted.length = 0;
  await sync.signedIn(ME);
  assert.deepEqual(backend.calls.upserted, []);
  assert.deepEqual(backend.calls.fetched, []);
});

test("a different account on this device replaces the local history instead of absorbing it", async () => {
  const backend = fakeBackend({ attempts: [attempt("theirs", "2026-12-05T00:00:00.000Z")] });
  const { store, sync } = setup({ backend, owner: "someone-else", local: [attempt("mine", "2026-12-04T00:00:00.000Z")] });
  await sync.signedIn(ME);
  assert.deepEqual(ids(store), ["theirs"]);
  assert.ok(!backend.rows.has("mine"), "the previous account's attempts are not uploaded");
  assert.equal(store.syncOwner(), ME.id);
});

test("settings: server copy applies on a device that never changed them", async () => {
  const remote = { data: { ...DEFAULT_SETTINGS, cornerBuffer: "A" }, updatedAt: "2026-12-01T00:00:00.000Z" };
  const { store, sync, applied } = setup({ backend: fakeBackend({ settings: remote }) });
  await sync.signedIn(ME);
  assert.equal(applied.length, 1);
  assert.equal(applied[0].cornerBuffer, "A");
  assert.equal(store.loadSettings().cornerBuffer, "A");
  assert.equal(store.settingsUpdatedAt(), remote.updatedAt);
});

test("settings: the newer copy wins in either direction", async () => {
  const remote = { data: { ...DEFAULT_SETTINGS, cornerBuffer: "A" }, updatedAt: "2026-12-01T00:00:00.000Z" };
  // local newer -> pushed
  const a = setup({ backend: fakeBackend({ settings: remote }),
    localSettings: { data: { ...DEFAULT_SETTINGS, cornerBuffer: "R" }, at: "2026-12-02T00:00:00.000Z" } });
  await a.sync.signedIn(ME);
  assert.equal(a.applied.length, 0);
  assert.equal(a.backend.settings.data.cornerBuffer, "R");
  assert.equal(a.backend.settings.updatedAt, "2026-12-02T00:00:00.000Z");
  // server newer -> applied
  const b = setup({ backend: fakeBackend({ settings: remote }),
    localSettings: { data: { ...DEFAULT_SETTINGS, cornerBuffer: "R" }, at: "2026-11-30T00:00:00.000Z" } });
  await b.sync.signedIn(ME);
  assert.equal(b.applied[0].cornerBuffer, "A");
  // no server copy -> local pushed
  const c = setup();
  await c.sync.signedIn(ME);
  assert.deepEqual(c.backend.settings.data, DEFAULT_SETTINGS);
});

test("pushAttempt only when signed in; a failure shows an error and the next sync retries it", async () => {
  const backend = fakeBackend();
  const { store, sync } = setup({ backend });
  await sync.pushAttempt(attempt("early", "2026-12-01T00:00:00.000Z"));
  assert.equal(backend.rows.size, 0, "signed out: nothing is sent");
  await sync.signedIn(ME);
  const a = attempt("new", "2026-12-06T00:00:00.000Z");
  store.addAttempt(a);
  backend.failOnce();
  await sync.pushAttempt(a);
  assert.equal(sync.state.status, "error");
  assert.equal(sync.state.error, "offline");
  await sync.resync();
  assert.equal(sync.state.status, "synced");
  assert.ok(backend.rows.has("new"));
});

test("a failed sync reports the error; signing out stops a sync in progress from finishing", async () => {
  const backend = fakeBackend();
  const { sync } = setup({ backend });
  backend.failOnce();
  await sync.signedIn(ME);
  assert.equal(sync.state.status, "error");

  const { store, sync: s2, backend: b2 } = setup({ local: [attempt("l", "2026-12-04T00:00:00.000Z")] });
  const p = s2.signedIn(ME);
  s2.signedOut();
  await p;
  assert.equal(s2.state.status, "off");
  assert.equal(store.syncOwner(), null, "the abandoned sync didn't claim the device");
  assert.ok(b2.calls.upserted.length <= 1);
});
