import { addDays, FLAG_REVIEW_MULTIPLIER, hotScore, type Period } from "@stars/shared";
import type {
  GitHubClient,
  JobRow,
  RepoInfo,
  RepoRow,
  SnapshotRow,
  Store,
  TrackedRepo,
  TrendingByPeriod,
  TrendingEntryRow,
} from "./types";

export const PERIODS: Period[] = ["daily", "weekly", "monthly"];

/**
 * Search queries that add agent-related candidates to the tracked set so they get
 * daily star snapshots (needed for computed rankings later). They are not ranked
 * or sent to the AI worker unless they also appear on GitHub Trending.
 */
export function searchQueries(today: string): string[] {
  const since = addDays(today, -30);
  return [
    `topic:ai-agent stars:>=200 pushed:>=${since}`,
    `topic:ai-agents stars:>=200 pushed:>=${since}`,
    `topic:mcp-server stars:>=100 pushed:>=${since}`,
    `topic:claude-code stars:>=100 pushed:>=${since}`,
    `topic:agent-skills stars:>=50 pushed:>=${since}`,
  ];
}

const NO_README = "no-readme";

export interface CollectDeps {
  store: Store;
  github: GitHubClient;
  fetchTrending: (period: Period) => Promise<TrendingByPeriod[Period]>;
  today: string;
  log?: (msg: string) => void;
}

export interface CollectResult {
  trending: Record<Period, number>;
  searched: number;
  reposUpserted: number;
  snapshots: number;
  entries: number;
  jobsEnqueued: number;
  flagged: string[];
}

const key = (fullName: string) => fullName.toLowerCase();

export async function collect(deps: CollectDeps): Promise<CollectResult> {
  const { store, github, today } = deps;
  const log = deps.log ?? console.log;

  // 1. GitHub Trending, all three periods.
  const trending = {} as TrendingByPeriod;
  for (const p of PERIODS) {
    trending[p] = await deps.fetchTrending(p);
    log(`trending ${p}: ${trending[p].length}`);
  }
  const trendingNames = [...new Set(PERIODS.flatMap((p) => trending[p].map((t) => t.fullName)))];

  // 2. Search API candidates (best effort: a failed query must not stop the run).
  const searched = new Set<string>();
  for (const q of searchQueries(today)) {
    try {
      for (const n of await github.search(q)) searched.add(n);
    } catch (e) {
      log(`search failed (${q}): ${(e as Error).message}`);
    }
  }
  const trendingKeys = new Set(trendingNames.map(key));
  const searchOnly = [...searched].filter((n) => !trendingKeys.has(key(n)));
  log(`search candidates: ${searchOnly.length}`);

  // 3. Metadata + stars for trending/search repos (by name) and all other tracked repos (by id).
  const byName = await github.fetchByNames([...trendingNames, ...searchOnly]);
  const infos = new Map<string, RepoInfo>(byName.map((r) => [r.id, r]));
  const tracked = await store.listTrackedRepos();
  const missingIds = tracked.map((t) => t.id).filter((id) => !infos.has(id));
  for (const r of await github.fetchByIds(missingIds)) infos.set(r.id, r);
  const all = [...infos.values()];

  // Previous state, read before upserting so README changes can be detected.
  const known = new Map<string, TrackedRepo>(tracked.map((t) => [t.id, t]));
  const unknownIds = all.map((r) => r.id).filter((id) => !known.has(id));
  for (const r of await store.getReposByIds(unknownIds)) known.set(r.id, r);

  // 4. repos + star_snapshots.
  const repoRows: RepoRow[] = all.map((r) => ({
    id: r.id,
    full_name: r.fullName,
    description: r.description,
    topics: r.topics,
    language: r.language,
    homepage: r.homepage,
    created_at: r.createdAt,
    readme_sha: r.readmeSha,
    is_tracked: true,
  }));
  await store.upsertRepos(repoRows);
  const snapshots: SnapshotRow[] = all.map((r) => ({ repo_id: r.id, date: today, stars: r.stars, forks: r.forks }));
  await store.upsertSnapshots(snapshots);
  log(`repos: ${repoRows.length}, snapshots: ${snapshots.length}`);

  // 5. trending_entries (source = github_trending).
  const infoByName = new Map<string, RepoInfo>(byName.map((r) => [key(r.fullName), r]));
  const entries: TrendingEntryRow[] = [];
  for (const p of PERIODS) {
    for (const t of trending[p]) {
      const info = infoByName.get(key(t.fullName));
      if (!info) {
        log(`skip ${t.fullName}: not found via API`);
        continue;
      }
      entries.push({
        date: today,
        period: p,
        source: "github_trending",
        rank: t.rank,
        repo_id: info.id,
        stars_gained: t.starsGained,
        hot_score: hotScore(t.starsGained, info.stars - t.starsGained),
      });
    }
  }
  await store.upsertTrendingEntries(entries);
  log(`trending entries: ${entries.length}`);

  const trendingIds = [...new Set(entries.map((e) => e.repo_id))];

  // 6. flag_review: log-only spike check on daily gains.
  const flagged = await findSpikes(store, entries.filter((e) => e.period === "daily"), today);
  for (const f of flagged) log(`flag_review ${f}`);

  // 7. ai_jobs for trending repos.
  const jobs = await planJobs(store, trendingIds.map((id) => infos.get(id)!), known);
  const jobsEnqueued = await store.enqueueJobs(jobs);
  log(`jobs: ${jobsEnqueued} new (${jobs.length} planned)`);

  return {
    trending: { daily: trending.daily.length, weekly: trending.weekly.length, monthly: trending.monthly.length },
    searched: searchOnly.length,
    reposUpserted: repoRows.length,
    snapshots: snapshots.length,
    entries: entries.length,
    jobsEnqueued,
    flagged,
  };
}

/**
 * - No classification yet, or README changed and the classification isn't manual → classify.
 * - Agent-related and summary missing or built from an older README → summarize.
 */
export async function planJobs(store: Store, repos: RepoInfo[], previous: Map<string, TrackedRepo>): Promise<JobRow[]> {
  const ids = repos.map((r) => r.id);
  const classes = new Map((await store.getClassifications(ids)).map((c) => [c.repo_id, c]));
  const sums = new Map((await store.getRepoSummaries(ids)).map((s) => [s.target_id, s]));

  const jobs: JobRow[] = [];
  for (const r of repos) {
    const sha = r.readmeSha ?? NO_README;
    const c = classes.get(r.id);
    const prevSha = previous.get(r.id)?.readme_sha ?? null;
    const readmeChanged = previous.has(r.id) && prevSha !== r.readmeSha;

    if (!c || (readmeChanged && c.method !== "manual")) {
      jobs.push({ kind: "classify", target_type: "repo", target_id: r.id, source_sha: sha });
    } else if (c.is_agent_related && sums.get(r.id)?.source_sha !== sha) {
      jobs.push({ kind: "summarize", target_type: "repo", target_id: r.id, source_sha: sha });
    }
  }
  return jobs;
}

/** Daily gain > FLAG_REVIEW_MULTIPLIER × trailing 7-day average (needs 8 consecutive snapshots). */
export async function findSpikes(store: Store, daily: TrendingEntryRow[], today: string): Promise<string[]> {
  if (daily.length === 0) return [];
  const since = addDays(today, -8);
  const snaps = await store.getSnapshotsSince(daily.map((d) => d.repo_id), since);
  const flagged: string[] = [];
  for (const e of daily) {
    const byDate = new Map(snaps.filter((s) => s.repo_id === e.repo_id).map((s) => [s.date, s.stars]));
    const start = byDate.get(addDays(today, -8));
    const end = byDate.get(addDays(today, -1));
    if (start === undefined || end === undefined) continue;
    const avg = (end - start) / 7;
    if (avg > 0 && e.stars_gained > avg * FLAG_REVIEW_MULTIPLIER) {
      flagged.push(`${e.repo_id} gained ${e.stars_gained} (7d avg ${avg.toFixed(1)})`);
    }
  }
  return flagged;
}
