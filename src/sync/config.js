// Supabase project for accounts + cloud history (spec §9). The publishable key is meant to be
// public: every table is protected by row-level security (each user reads/writes only their rows).
export const SUPABASE_URL = "https://cztwkwzabrfednsqxjxs.supabase.co";
export const SUPABASE_KEY = "sb_publishable_dk4WjcRhUZ701O7yHQ0ZTg_ptillECf";
// Pinned ESM build; loaded lazily so the app works (signed out) if the CDN is unreachable.
export const SUPABASE_LIB = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/+esm";
