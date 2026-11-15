import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "@stars/shared";

/**
 * Re-runs classification after the criteria change (`--reclassify`).
 *
 * A repo is only reclassified when its README changes, and ai_jobs is unique on
 * (kind, target, source_sha), so a new job for the same README can't be inserted.
 * Instead the repo's latest classify job is reset to pending. Manual classifications
 * and repos already marked agent-related are left alone.
 */

export interface ReclassifyCandidate {
  repo_id: string;
  is_agent_related: boolean;
  method: "rule" | "llm" | "manual";
}

export interface ClassifyJobRef {
  id: number;
  target_id: string;
}

export interface ReclassifyPlan {
  /** Latest classify job id per repo, to reset to pending. */
  resetJobIds: number[];
  /** Repos with no classify job to reset (should not happen; inserted fresh). */
  insertRepoIds: string[];
}

export function planReclassify(classifications: ReclassifyCandidate[], jobs: ClassifyJobRef[]): ReclassifyPlan {
  const latest = new Map<string, number>();
  for (const j of jobs) latest.set(j.target_id, Math.max(j.id, latest.get(j.target_id) ?? -Infinity));

  const resetJobIds: number[] = [];
  const insertRepoIds: string[] = [];
  for (const c of classifications) {
    if (c.method === "manual" || c.is_agent_related) continue;
    const id = latest.get(c.repo_id);
    if (id === undefined) insertRepoIds.push(c.repo_id);
    else resetJobIds.push(id);
  }
  return { resetJobIds, insertRepoIds };
}

const CHUNK = 200;

function chunk<T>(arr: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function check<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as T;
}

/** Requeues non-agent repos that were on Trending in the last `sinceDays` days. Returns the number requeued. */
export async function requeueClassify(
  db: SupabaseClient,
  opts: { today: string; sinceDays: number; dryRun: boolean; log?: (msg: string) => void },
): Promise<number> {
  const log = opts.log ?? console.log;
  const since = addDays(opts.today, -opts.sinceDays);

  const entries = check<{ repo_id: string }[]>(
    await db.from("trending_entries").select("repo_id").gte("date", since),
    "select trending_entries",
  );
  const repoIds = [...new Set(entries.map((e) => e.repo_id))];

  const classifications: ReclassifyCandidate[] = [];
  const jobs: ClassifyJobRef[] = [];
  for (const ids of chunk(repoIds)) {
    classifications.push(
      ...check<ReclassifyCandidate[]>(
        await db.from("classifications").select("repo_id, is_agent_related, method").in("repo_id", ids),
        "select classifications",
      ),
    );
    jobs.push(
      ...check<ClassifyJobRef[]>(
        await db.from("ai_jobs").select("id, target_id").eq("kind", "classify").eq("target_type", "repo").in("target_id", ids),
        "select ai_jobs",
      ),
    );
  }

  const plan = planReclassify(classifications, jobs);
  const total = plan.resetJobIds.length + plan.insertRepoIds.length;
  log(`reclassify: ${total} non-agent repos from Trending since ${since} (${repoIds.length} checked)`);
  if (opts.dryRun || total === 0) return total;

  for (const ids of chunk(plan.resetJobIds)) {
    check(
      await db
        .from("ai_jobs")
        .update({ status: "pending", attempts: 0, error: null, locked_at: null, finished_at: null })
        .in("id", ids),
      "reset classify jobs",
    );
  }
  for (const ids of chunk(plan.insertRepoIds)) {
    const repos = check<{ id: string; readme_sha: string | null }[]>(
      await db.from("repos").select("id, readme_sha").in("id", ids),
      "select repos",
    );
    check(
      await db.from("ai_jobs").upsert(
        repos.map((r) => ({ kind: "classify", target_type: "repo", target_id: r.id, source_sha: r.readme_sha ?? "no-readme" })),
        { onConflict: "kind,target_type,target_id,source_sha", ignoreDuplicates: true },
      ),
      "insert classify jobs",
    );
  }
  return total;
}
