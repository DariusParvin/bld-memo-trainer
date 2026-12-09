// Cloud sync of attempts and settings for a signed-in user. No DOM, no network of its own:
// the backend is injected (src/sync/supabase.js in the browser, a fake in tests).
// The device's localStorage stays the source the app reads; sync only copies in both directions.
//
// backend: {
//   listAttemptIds(): Promise<string[]>
//   getAttempts(ids: string[]): Promise<attempt[]>
//   upsertAttempts(attempts: attempt[]): Promise<void>
//   getSettings(): Promise<{ data, updatedAt } | null>
//   saveSettings(data, updatedAt: string): Promise<void>
// }

const CHUNK = 100;
const chunks = (xs) => Array.from({ length: Math.ceil(xs.length / CHUNK) }, (_, i) => xs.slice(i * CHUNK, (i + 1) * CHUNK));

/**
 * @param {{store, backend, applySettings:(s:object)=>void, onChange?:(state)=>void}} deps
 *   applySettings: put settings that came from the server into the running app (and the store).
 */
export function createSync({ store, backend, applySettings, onChange = () => {} }) {
  /** status: "off" (signed out) | "syncing" | "synced" | "error" */
  const state = { status: "off", user: null, error: null, added: 0 };
  let run = 0; // bumps on every sign-in/out so a stale reconcile can't write over a newer one
  const set = (patch) => { Object.assign(state, patch); onChange(state); };
  const fail = (err) => set({ status: "error", error: String(err?.message ?? err) });

  async function reconcile(user, my) {
    const owner = store.syncOwner();
    const foreign = owner != null && owner !== user.id; // history on this device is another account's
    const remoteIds = await backend.listAttemptIds();
    if (my !== run) return;
    const remote = new Set(remoteIds);
    let added = 0;
    if (foreign) {
      const theirs = [];
      for (const c of chunks(remoteIds)) theirs.push(...(await backend.getAttempts(c)));
      if (my !== run) return;
      store.replaceAttempts(theirs);
      added = theirs.length;
    } else {
      const local = store.loadAttempts();
      const up = local.filter((a) => !remote.has(a.id));
      for (const c of chunks(up)) await backend.upsertAttempts(c);
      const have = new Set(local.map((a) => a.id));
      const down = remoteIds.filter((id) => !have.has(id));
      for (const c of chunks(down)) {
        const got = await backend.getAttempts(c);
        if (my !== run) return;
        added += store.mergeAttempts(got);
      }
    }
    if (my !== run) return;
    store.setSyncOwner(user.id);

    // Settings: the newer copy wins; a device that never changed its settings takes the server's.
    const rs = await backend.getSettings();
    if (my !== run) return;
    const localAt = foreign ? null : store.settingsUpdatedAt();
    if (rs && (localAt == null || rs.updatedAt >= localAt)) {
      applySettings(rs.data);
      store.saveSettings(rs.data, rs.updatedAt);
    } else {
      await backend.saveSettings(store.loadSettings(), localAt ?? new Date().toISOString());
    }
    if (my !== run) return;
    set({ status: "synced", error: null, added });
  }

  return {
    state,
    /** A user signed in (or a page loaded with a session): copy both ways. */
    async signedIn(user) {
      const my = ++run;
      set({ status: "syncing", user, error: null, added: 0 });
      try { await reconcile(user, my); } catch (err) { if (my === run) fail(err); }
    },
    signedOut() {
      run++;
      set({ status: "off", user: null, error: null, added: 0 });
    },
    /** A new or changed attempt: send it up. A failure is retried by the next reconcile. */
    async pushAttempt(a) {
      if (!state.user) return;
      const my = run;
      try { await backend.upsertAttempts([a]); if (my === run && state.status === "error") set({ status: "synced", error: null }); }
      catch (err) { if (my === run) fail(err); }
    },
    async pushSettings() {
      if (!state.user) return;
      const my = run;
      try { await backend.saveSettings(store.loadSettings(), store.settingsUpdatedAt() ?? new Date().toISOString()); }
      catch (err) { if (my === run) fail(err); }
    },
    /** Retry after an error (or on demand). */
    resync() { return state.user ? this.signedIn(state.user) : Promise.resolve(); },
  };
}
