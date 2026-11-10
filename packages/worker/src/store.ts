import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClassificationRecord, Job, RepoRecord, SummaryRecord, WorkerStore } from "./types";

export const MAX_ATTEMPTS = 3;

function check<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as T;
}

/** Store backed by Supabase with the service role key. */
export function createSupabaseStore(db: SupabaseClient): WorkerStore {
  const now = () => new Date().toISOString();

  return {
    async claimJob(excludeIds) {
      const rows = check<Job[]>(await db.rpc("claim_ai_job", { exclude_ids: excludeIds }), "claim_ai_job");
      return rows[0] ?? null;
    },

    async getRepo(id) {
      return check<RepoRecord | null>(
        await db.from("repos").select("id, full_name, description, topics, language").eq("id", id).maybeSingle(),
        "select repo",
      );
    },

    async getClassification(repoId) {
      return check<ClassificationRecord | null>(
        await db
          .from("classifications")
          .select("repo_id, is_agent_related, category, tags, confidence, reason, method, model")
          .eq("repo_id", repoId)
          .maybeSingle(),
        "select classification",
      );
    },

    async saveClassification(row) {
      // Never overwrite a manual classification, even if one appeared since we read it.
      const current = await this.getClassification(row.repo_id);
      if (current?.method === "manual") return;
      check(await db.from("classifications").upsert({ ...row, classified_at: now() }, { onConflict: "repo_id" }), "upsert classification");
    },

    async saveSummary(row: SummaryRecord) {
      check(
        await db.from("summaries").upsert({ ...row, generated_at: now() }, { onConflict: "target_type,target_id,lang" }),
        "upsert summary",
      );
    },

    async enqueueSummarize(repoId, sourceSha) {
      check(
        await db
          .from("ai_jobs")
          .upsert(
            { kind: "summarize", target_type: "repo", target_id: repoId, source_sha: sourceSha },
            { onConflict: "kind,target_type,target_id,source_sha", ignoreDuplicates: true },
          ),
        "enqueue summarize",
      );
    },

    async finishJob(id, status, note) {
      check(
        await db.from("ai_jobs").update({ status, error: note ?? null, finished_at: now(), locked_at: null }).eq("id", id),
        "finish job",
      );
    },

    async failJob(job, error) {
      const failed = job.attempts >= MAX_ATTEMPTS;
      check(
        await db
          .from("ai_jobs")
          .update({ status: failed ? "failed" : "pending", error, locked_at: null, finished_at: failed ? now() : null })
          .eq("id", job.id),
        "fail job",
      );
    },

    async releaseJob(job) {
      check(
        await db.from("ai_jobs").update({ status: "pending", attempts: Math.max(0, job.attempts - 1), locked_at: null }).eq("id", job.id),
        "release job",
      );
    },

    async countLlmCallsSince(iso) {
      const c = await db.from("classifications").select("repo_id", { count: "exact", head: true }).eq("method", "llm").gte("classified_at", iso);
      if (c.error) throw new Error(`count classifications: ${c.error.message}`);
      const s = await db.from("summaries").select("target_id", { count: "exact", head: true }).gte("generated_at", iso);
      if (s.error) throw new Error(`count summaries: ${s.error.message}`);
      return (c.count ?? 0) + (s.count ?? 0);
    },
  };
}
