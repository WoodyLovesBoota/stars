import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null | undefined;

/**
 * Read-only client (anon key + RLS). Returns null when env is missing, so local dev shows the
 * empty "nothing collected yet" state. On Vercel missing env fails the build instead of
 * silently publishing an empty site.
 */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    if (process.env.VERCEL) throw new Error("SUPABASE_URL and SUPABASE_ANON_KEY must be set on Vercel.");
    console.warn("[web] SUPABASE_URL / SUPABASE_ANON_KEY not set: showing empty rankings.");
  }
  client = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
  return client;
}
