import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { todayKst } from "@stars/shared";
import { createDryRunStore } from "./dry-run-store";
import { collectSecrets } from "./leak-guard";
import { runOnce } from "./process";
import { requeueClassify } from "./reclassify";
import { fetchReadme } from "./readme";
import { createCodexRunner } from "./runners/codex";
import { createLocalRunner } from "./runners/local";
import { createSupabaseStore } from "./store";
import type { LLMRunner } from "./types";

// Repo-root .env (pnpm runs this from packages/worker). Existing env vars win.
const ROOT_ENV = resolve(dirname(fileURLToPath(import.meta.url)), "../../../.env");
if (existsSync(ROOT_ENV)) process.loadEnvFile(ROOT_ENV);

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function createRunner(): LLMRunner {
  const kind = process.env.LLM_RUNNER ?? "codex";
  if (kind === "local") return createLocalRunner(env("LOCAL_LLM_BASE_URL"), env("LOCAL_LLM_MODEL"));
  if (kind !== "codex") throw new Error(`Unknown LLM_RUNNER: ${kind}`);
  return createCodexRunner({ workDir: join(tmpdir(), "agent-trends"), model: process.env.CODEX_MODEL || undefined });
}

async function triggerDeploy() {
  const url = process.env.VERCEL_DEPLOY_HOOK_URL;
  if (!url) {
    console.log("deploy hook: not configured, skipped");
    return;
  }
  const res = await fetch(url, { method: "POST" });
  console.log(`deploy hook: HTTP ${res.status}`);
}

async function main() {
  if (!process.argv.includes("--once")) {
    throw new Error(
      "Run with --once (launchd schedules hourly runs). Add --dry-run to print results without writing, --reclassify to re-judge recent non-agent repos first.",
    );
  }
  const dryRun = process.argv.includes("--dry-run");
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const runner = createRunner();
  const today = todayKst();

  const print = (label: string, value: unknown) => console.log(`[dry-run] ${label}:\n${JSON.stringify(value, null, 2)}`);
  const store = dryRun ? createDryRunStore(db, print) : createSupabaseStore(db);

  console.log(`worker ${new Date().toISOString()} runner=${runner.model}${dryRun ? " (dry run: no DB writes)" : ""}`);
  // After the classify criteria change: put recent non-agent repos back in the queue (manual ones are kept).
  if (process.argv.includes("--reclassify")) {
    await requeueClassify(db, { today, sinceDays: Number(argValue("--since-days") ?? 30), dryRun });
  }
  const result = await runOnce(
    { store, runner, fetchReadme: (n) => fetchReadme(n, process.env.GH_TOKEN || undefined), secrets: collectSecrets() },
    {
      dailyLimit: Number(process.env.WORKER_DAILY_LIMIT ?? 50),
      maxJobs: Number(argValue("--limit") ?? (dryRun ? 4 : 30)),
      dayStartIso: `${today}T00:00:00+09:00`,
    },
  );
  console.log(JSON.stringify(result));

  if (!dryRun && result.saved > 0) await triggerDeploy();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
