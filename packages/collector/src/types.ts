import type { Period } from "@stars/shared";

export interface TrendingItem {
  fullName: string;
  rank: number;
  starsGained: number;
}

export type TrendingByPeriod = Record<Period, TrendingItem[]>;

/** Repository metadata fetched from GitHub GraphQL. */
export interface RepoInfo {
  id: string;
  fullName: string;
  description: string | null;
  topics: string[];
  language: string | null;
  homepage: string | null;
  createdAt: string;
  stars: number;
  forks: number;
  readmeSha: string | null;
}

export interface GitHubClient {
  fetchByNames(fullNames: string[]): Promise<RepoInfo[]>;
  fetchByIds(ids: string[]): Promise<RepoInfo[]>;
  /** Returns owner/name of matching repositories. */
  search(query: string): Promise<string[]>;
}

export interface TrackedRepo {
  id: string;
  full_name: string;
  readme_sha: string | null;
}

export interface ClassificationState {
  repo_id: string;
  is_agent_related: boolean;
  method: "rule" | "llm" | "manual" | null;
}

export interface SummaryState {
  target_id: string;
  source_sha: string | null;
}

export interface SnapshotRow {
  repo_id: string;
  date: string;
  stars: number;
  forks: number | null;
}

export interface TrendingEntryRow {
  date: string;
  period: Period;
  source: "github_trending" | "computed";
  rank: number;
  repo_id: string;
  stars_gained: number;
  hot_score: number;
}

export interface RepoRow {
  id: string;
  full_name: string;
  description: string | null;
  topics: string[];
  language: string | null;
  homepage: string | null;
  created_at: string;
  readme_sha: string | null;
  is_tracked: boolean;
}

export interface JobRow {
  kind: "classify" | "summarize";
  target_type: "repo";
  target_id: string;
  source_sha: string;
}

/** Persistence used by the collector. Implemented by SupabaseStore; tests use an in-memory fake. */
export interface Store {
  listTrackedRepos(): Promise<TrackedRepo[]>;
  getReposByIds(ids: string[]): Promise<TrackedRepo[]>;
  upsertRepos(rows: RepoRow[]): Promise<void>;
  upsertSnapshots(rows: SnapshotRow[]): Promise<void>;
  getSnapshotsSince(repoIds: string[], sinceDate: string): Promise<SnapshotRow[]>;
  upsertTrendingEntries(rows: TrendingEntryRow[]): Promise<void>;
  getClassifications(repoIds: string[]): Promise<ClassificationState[]>;
  getRepoSummaries(repoIds: string[]): Promise<SummaryState[]>;
  /** Inserts jobs, ignoring ones that already exist (same kind/target/source_sha). Returns inserted count. */
  enqueueJobs(rows: JobRow[]): Promise<number>;
}
