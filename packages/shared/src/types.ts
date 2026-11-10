export type Period = "daily" | "weekly" | "monthly";
export type TrendingSource = "github_trending" | "computed";
export type SkillKind = "skill" | "plugin" | "mcp" | "subagent";

export interface BeforeAfter {
  scenario: string;
  before: string;
  after: string;
  try_prompt: string;
}

/** One row of the `v_trending_cards` view. */
export interface TrendingCardRow {
  date: string;
  period: Period;
  source: TrendingSource;
  rank: number;
  repo_id: string;
  stars_gained: number | null;
  hot_score: number | null;
  prev_rank: number | null;
  streak_days: number;
  full_name: string;
  description: string | null;
  topics: string[] | null;
  language: string | null;
  homepage: string | null;
  total_stars: number | null;
  skill_count: number;
  category: string | null;
  tags: string[] | null;
  tagline: string | null;
  what: string | null;
  why_trending: string | null;
  install: string | null;
  usage: string[] | null;
  example: string | null;
  before_after: BeforeAfter | null;
  claude_code_prompt: string | null;
  generated_at: string | null;
}

export interface StarSnapshotRow {
  date: string;
  stars: number;
}

export interface SkillRow {
  id: string;
  path: string;
  name: string | null;
  description: string | null;
  kind: SkillKind | null;
}
