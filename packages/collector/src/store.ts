import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClassificationState, JobRow, RepoRow, SnapshotRow, Store, SummaryState, TrackedRepo, TrendingEntryRow } from "./types";

const PAGE = 1000;
const IN_CHUNK = 200;

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function check<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as T;
}

/** Store backed by Supabase with the service role key (bypasses RLS). */
export function createSupabaseStore(db: SupabaseClient): Store {
  async function selectIn<T>(table: string, columns: string, column: string, values: string[], extra?: (q: any) => any): Promise<T[]> {
    const out: T[] = [];
    for (const part of chunk(values, IN_CHUNK)) {
      let q = db.from(table).select(columns).in(column, part);
      if (extra) q = extra(q);
      const res = (await q) as { data: T[] | null; error: { message: string } | null };
      out.push(...check<T[]>(res, `select ${table}`));
    }
    return out;
  }

  async function upsert(table: string, rows: object[], onConflict: string) {
    for (const part of chunk(rows, 500)) {
      check(await db.from(table).upsert(part, { onConflict }), `upsert ${table}`);
    }
  }

  return {
    async listTrackedRepos() {
      const out: TrackedRepo[] = [];
      for (let from = 0; ; from += PAGE) {
        const rows = check<TrackedRepo[]>(
          await db.from("repos").select("id, full_name, readme_sha").eq("is_tracked", true).order("id").range(from, from + PAGE - 1),
          "select repos",
        );
        out.push(...rows);
        if (rows.length < PAGE) return out;
      }
    },

    getReposByIds: (ids) => selectIn<TrackedRepo>("repos", "id, full_name, readme_sha", "id", ids),

    upsertRepos: (rows: RepoRow[]) => upsert("repos", rows, "id"),

    upsertSnapshots: (rows: SnapshotRow[]) => upsert("star_snapshots", rows, "repo_id,date"),

    getSnapshotsSince: (repoIds, since) =>
      selectIn<SnapshotRow>("star_snapshots", "repo_id, date, stars, forks", "repo_id", repoIds, (q) => q.gte("date", since)),

    upsertTrendingEntries: (rows: TrendingEntryRow[]) => upsert("trending_entries", rows, "date,period,source,repo_id"),

    getClassifications: (ids) =>
      selectIn<ClassificationState>("classifications", "repo_id, is_agent_related, method", "repo_id", ids),

    getRepoSummaries: (ids) =>
      selectIn<SummaryState>("summaries", "target_id, source_sha", "target_id", ids, (q) => q.eq("target_type", "repo").eq("lang", "ko")),

    async enqueueJobs(rows: JobRow[]) {
      let inserted = 0;
      for (const part of chunk(rows, 500)) {
        const data = check<{ id: number }[]>(
          await db
            .from("ai_jobs")
            .upsert(part, { onConflict: "kind,target_type,target_id,source_sha", ignoreDuplicates: true })
            .select("id"),
          "insert ai_jobs",
        );
        inserted += data.length;
      }
      return inserted;
    },
  };
}
