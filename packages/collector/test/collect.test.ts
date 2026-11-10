import { describe, expect, it } from "vitest";
import { collect } from "../src/collect";
import type {
  ClassificationState,
  GitHubClient,
  JobRow,
  RepoInfo,
  RepoRow,
  SnapshotRow,
  Store,
  SummaryState,
  TrendingEntryRow,
} from "../src/types";

const TODAY = "2026-11-10";

function info(id: string, fullName: string, stars: number, readmeSha: string | null = `sha-${id}`): RepoInfo {
  return { id, fullName, description: null, topics: [], language: "TypeScript", homepage: null, createdAt: "2025-01-01T00:00:00Z", stars, forks: 1, readmeSha };
}

class MemoryStore implements Store {
  repos = new Map<string, RepoRow>();
  snapshots: SnapshotRow[] = [];
  entries: TrendingEntryRow[] = [];
  classes: ClassificationState[] = [];
  sums: SummaryState[] = [];
  jobs: JobRow[] = [];

  async listTrackedRepos() {
    return [...this.repos.values()].filter((r) => r.is_tracked).map(({ id, full_name, readme_sha }) => ({ id, full_name, readme_sha }));
  }
  async getReposByIds(ids: string[]) {
    return ids.flatMap((id) => {
      const r = this.repos.get(id);
      return r ? [{ id: r.id, full_name: r.full_name, readme_sha: r.readme_sha }] : [];
    });
  }
  async upsertRepos(rows: RepoRow[]) {
    for (const r of rows) this.repos.set(r.id, r);
  }
  async upsertSnapshots(rows: SnapshotRow[]) {
    for (const r of rows) {
      this.snapshots = this.snapshots.filter((s) => !(s.repo_id === r.repo_id && s.date === r.date));
      this.snapshots.push(r);
    }
  }
  async getSnapshotsSince(ids: string[], since: string) {
    return this.snapshots.filter((s) => ids.includes(s.repo_id) && s.date >= since);
  }
  async upsertTrendingEntries(rows: TrendingEntryRow[]) {
    this.entries.push(...rows);
  }
  async getClassifications(ids: string[]) {
    return this.classes.filter((c) => ids.includes(c.repo_id));
  }
  async getRepoSummaries(ids: string[]) {
    return this.sums.filter((s) => ids.includes(s.target_id));
  }
  async enqueueJobs(rows: JobRow[]) {
    const k = (j: JobRow) => `${j.kind}|${j.target_id}|${j.source_sha}`;
    const fresh = rows.filter((r) => !this.jobs.some((j) => k(j) === k(r)));
    this.jobs.push(...fresh);
    return fresh.length;
  }
}

function fakeGitHub(repos: RepoInfo[], searchResult: string[] = []): GitHubClient & { idCalls: string[][] } {
  const idCalls: string[][] = [];
  return {
    idCalls,
    async fetchByNames(names) {
      const want = new Set(names.map((n) => n.toLowerCase()));
      return repos.filter((r) => want.has(r.fullName.toLowerCase()));
    },
    async fetchByIds(ids) {
      idCalls.push(ids);
      return repos.filter((r) => ids.includes(r.id));
    },
    async search() {
      return searchResult;
    },
  };
}

const trending = {
  daily: [
    { fullName: "a/one", rank: 1, starsGained: 500 },
    { fullName: "b/two", rank: 2, starsGained: 300 },
    { fullName: "gone/repo", rank: 3, starsGained: 100 },
  ],
  weekly: [{ fullName: "a/one", rank: 1, starsGained: 2000 }],
  monthly: [{ fullName: "B/Two", rank: 1, starsGained: 5000 }],
};

function run(store: MemoryStore, gh: GitHubClient, today = TODAY) {
  return collect({ store, github: gh, fetchTrending: async (p) => trending[p], today, log: () => {} });
}

describe("collect", () => {
  it("stores repos, snapshots, entries and classify jobs for new repos", async () => {
    const store = new MemoryStore();
    const gh = fakeGitHub([info("R1", "a/one", 10000), info("R2", "b/two", 800), info("R3", "c/searched", 5000)], ["c/searched", "a/one"]);
    const res = await run(store, gh);

    expect([...store.repos.keys()].sort()).toEqual(["R1", "R2", "R3"]);
    expect(store.snapshots).toHaveLength(3);
    // gone/repo is skipped; case-insensitive match for B/Two
    expect(store.entries.map((e) => `${e.period}:${e.repo_id}`)).toEqual(["daily:R1", "daily:R2", "weekly:R1", "monthly:R2"]);
    // search-only repo is tracked but not sent to the worker
    expect(store.jobs.map((j) => `${j.kind}:${j.target_id}`).sort()).toEqual(["classify:R1", "classify:R2"]);
    expect(res.searched).toBe(1);
    expect(res.jobsEnqueued).toBe(2);
  });

  it("computes hot score from stars before the gain", async () => {
    const store = new MemoryStore();
    await run(store, fakeGitHub([info("R1", "a/one", 10000), info("R2", "b/two", 800)]));
    const daily = store.entries.filter((e) => e.period === "daily");
    expect(daily[1]!.hot_score).toBeGreaterThan(daily[0]!.hot_score / 2);
    expect(daily[0]!.hot_score).toBeCloseTo(500 * Math.log10(1 + (500 / (9500 + 100)) * 100));
  });

  it("snapshots tracked repos that are not trending today via fetchByIds", async () => {
    const store = new MemoryStore();
    store.repos.set("OLD", { id: "OLD", full_name: "x/old", description: null, topics: [], language: null, homepage: null, created_at: "", readme_sha: "s", is_tracked: true });
    const gh = fakeGitHub([info("R1", "a/one", 1), info("R2", "b/two", 1), info("OLD", "x/old-renamed", 42)]);
    await run(store, gh);
    expect(gh.idCalls).toEqual([["OLD"]]);
    expect(store.repos.get("OLD")!.full_name).toBe("x/old-renamed");
    expect(store.snapshots.find((s) => s.repo_id === "OLD")!.stars).toBe(42);
  });

  it("plans summarize for agent repos with stale summaries and reclassifies on README change", async () => {
    const store = new MemoryStore();
    const base = { description: null, topics: [], language: null, homepage: null, created_at: "", is_tracked: true };
    store.repos.set("R1", { ...base, id: "R1", full_name: "a/one", readme_sha: "sha-R1" });
    store.repos.set("R2", { ...base, id: "R2", full_name: "b/two", readme_sha: "old" });
    store.classes.push({ repo_id: "R1", is_agent_related: true, method: "llm" }, { repo_id: "R2", is_agent_related: true, method: "manual" });
    store.sums.push({ target_id: "R1", source_sha: "older" });
    await run(store, fakeGitHub([info("R1", "a/one", 1), info("R2", "b/two", 1)]));
    // R1: same README, stale summary → summarize. R2: README changed but manual → no reclassify; no summary → summarize.
    expect(store.jobs.map((j) => `${j.kind}:${j.target_id}:${j.source_sha}`).sort()).toEqual(["summarize:R1:sha-R1", "summarize:R2:sha-R2"]);
  });

  it("does not enqueue duplicates on a second run", async () => {
    const store = new MemoryStore();
    const gh = fakeGitHub([info("R1", "a/one", 1), info("R2", "b/two", 1, null)]);
    await run(store, gh);
    const second = await run(store, gh);
    expect(second.jobsEnqueued).toBe(0);
    expect(store.jobs.find((j) => j.target_id === "R2")!.source_sha).toBe("no-readme");
  });

  it("flags daily spikes over 20x the trailing 7-day average", async () => {
    const store = new MemoryStore();
    store.snapshots.push(
      { repo_id: "R1", date: "2026-11-02", stars: 1000, forks: 0 },
      { repo_id: "R1", date: "2026-11-09", stars: 1070, forks: 0 }, // avg 10/day, today +500
    );
    const res = await run(store, fakeGitHub([info("R1", "a/one", 1570), info("R2", "b/two", 1)]));
    expect(res.flagged).toHaveLength(1);
    expect(res.flagged[0]).toContain("R1");
  });
});
