import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseStore } from "./store";
import type { ClassificationRecord, Job, WorkerStore } from "./types";

/**
 * Reads real data but writes nothing: pending jobs are peeked (not claimed) and
 * results are printed instead of saved.
 */
export function createDryRunStore(db: SupabaseClient, print: (label: string, value: unknown) => void): WorkerStore {
  const real = createSupabaseStore(db);
  let queue: Job[] | null = null;
  let fakeId = -1;
  // Classifications made during this dry run, so a follow-up summarize can be shown too.
  const local = new Map<string, ClassificationRecord>();

  return {
    ...real,
    async claimJob() {
      if (!queue) {
        const res = await db
          .from("ai_jobs")
          .select("id, kind, target_type, target_id, source_sha, attempts")
          .eq("status", "pending")
          .order("id")
          .limit(50);
        if (res.error) throw new Error(`peek ai_jobs: ${res.error.message}`);
        queue = (res.data ?? []) as Job[];
      }
      return queue.shift() ?? null;
    },
    async getClassification(repoId) {
      return local.get(repoId) ?? real.getClassification(repoId);
    },
    async saveClassification(row) {
      local.set(row.repo_id, row);
      print("classification", row);
    },
    async saveSummary(row) {
      print("summary", row);
    },
    async enqueueSummarize(repoId, sha) {
      // Run the summarize right after its classify so both results are visible.
      queue?.unshift({ id: fakeId--, kind: "summarize", target_type: "repo", target_id: repoId, source_sha: sha, attempts: 1 });
    },
    async finishJob() {},
    async failJob() {},
    async releaseJob() {},
  };
}
