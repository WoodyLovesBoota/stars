import { createClient } from "@supabase/supabase-js";
import { todayKst } from "@stars/shared";
import { collect } from "./collect";
import { createDryRunStore } from "./dry-run-store";
import { createGitHubClient } from "./github";
import { createSupabaseStore } from "./store";
import { fetchTrending } from "./trending";

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const store = dryRun
    ? createDryRunStore()
    : createSupabaseStore(createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } }));
  const today = todayKst();
  console.log(`collect ${today}${dryRun ? " (dry run: no DB writes)" : ""}`);
  const result = await collect({
    store,
    github: createGitHubClient(env("GH_TOKEN")),
    fetchTrending: (p) => fetchTrending(p),
    today,
  });
  console.log(JSON.stringify(result, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
