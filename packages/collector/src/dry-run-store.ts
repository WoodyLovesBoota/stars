import type { Store } from "./types";

/** Store that reads nothing and writes nothing. Used by `--dry-run` to exercise GitHub calls only. */
export function createDryRunStore(log: (msg: string) => void = console.log): Store {
  return {
    listTrackedRepos: async () => [],
    getReposByIds: async () => [],
    upsertRepos: async (rows) => log(`[dry-run] repos: ${rows.map((r) => `${r.full_name}${r.readme_sha ? "" : " (no README)"}`).join(", ")}`),
    upsertSnapshots: async () => {},
    getSnapshotsSince: async () => [],
    upsertTrendingEntries: async (rows) => {
      for (const r of rows) log(`[dry-run] ${r.period} #${r.rank} ${r.repo_id} +${r.stars_gained} hot=${r.hot_score.toFixed(1)}`);
    },
    getClassifications: async () => [],
    getRepoSummaries: async () => [],
    enqueueJobs: async (rows) => rows.length,
  };
}
