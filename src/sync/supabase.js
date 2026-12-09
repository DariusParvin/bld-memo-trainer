// Browser-only: Supabase auth (Google) and the table backend that src/sync/sync.js drives.
import { SUPABASE_URL, SUPABASE_KEY, SUPABASE_LIB } from "./config.js";

const PAGE = 1000; // PostgREST's default max rows per request

/**
 * @param {{onUser:(user:{id,email,name,avatar}|null)=>void, onError?:(msg:string)=>void}} on
 *   onUser fires once on load (null when signed out) and again whenever the signed-in user changes.
 */
export async function createCloud({ onUser, onError = () => {} }) {
  const { createClient } = await import(SUPABASE_LIB);
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });

  // Google sends back ?code=… (or ?error=…): show any error, then tidy the address bar.
  const params = new URLSearchParams(location.search);
  const urlError = params.get("error_description") || params.get("error");
  if (urlError) onError(urlError);

  let userId;
  let uid = null;
  client.auth.onAuthStateChange((event, session) => {
    const u = session?.user ?? null;
    uid = u?.id ?? null;
    if (params.has("code") || urlError) history.replaceState(null, "", location.pathname + location.hash);
    if (uid === userId) return; // token refreshes etc.
    userId = uid;
    const meta = u?.user_metadata ?? {};
    // Defer: calling Supabase from inside this callback can deadlock the auth lock.
    setTimeout(() => onUser(u && { id: u.id, email: u.email, name: meta.full_name || meta.name || u.email, avatar: meta.avatar_url || null }));
  });

  const need = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
  const attempts = () => client.from("attempts");

  return {
    signIn: () => client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: location.origin + location.pathname },
    }).then((r) => need(r)),
    signOut: () => client.auth.signOut().then((r) => need(r)),
    backend: {
      async listAttemptIds() {
        const ids = [];
        for (let from = 0; ; from += PAGE) {
          const rows = need(await attempts().select("id").order("ts").order("id").range(from, from + PAGE - 1));
          ids.push(...rows.map((r) => r.id));
          if (rows.length < PAGE) return ids;
        }
      },
      async getAttempts(ids) {
        return need(await attempts().select("data").in("id", ids)).map((r) => r.data);
      },
      async upsertAttempts(list) {
        need(await attempts().upsert(list.map((a) => ({ user_id: uid, id: a.id, ts: a.ts, data: a })), { onConflict: "user_id,id" }));
      },
      async getSettings() {
        const row = need(await client.from("settings").select("data, updated_at").maybeSingle());
        return row && { data: row.data, updatedAt: new Date(row.updated_at).toISOString() };
      },
      async saveSettings(data, updatedAt) {
        need(await client.from("settings").upsert({ user_id: uid, data, updated_at: updatedAt }));
      },
    },
  };
}
