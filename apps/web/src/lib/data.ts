import "server-only";
import type { Period, SkillRow, StarSnapshotRow, TrendingCardRow } from "@stars/shared";
import { fixtureBestDailyRank, fixtureCards, fixtureSkills, fixtureSnapshots } from "./fixtures";
import { addDays, todayKst } from "./format";
import { getSupabase } from "./supabase";

export const PERIODS: readonly Period[] = ["daily", "weekly", "monthly"];
const HOME_LIMIT = 50;

export interface PeriodRanking {
  /** Collection date (YYYY-MM-DD) or null when nothing has been collected yet. */
  date: string | null;
  rows: TrendingCardRow[];
}

export type HomeData = Record<Period, PeriodRanking>;

/** Prefer `computed` rows over `github_trending` for the same date (CLAUDE.md §6). */
function pickSource(rows: TrendingCardRow[]): TrendingCardRow[] {
  const computed = rows.filter((r) => r.source === "computed");
  const chosen = computed.length > 0 ? computed : rows.filter((r) => r.source === "github_trending");
  return chosen.sort((a, b) => a.rank - b.rank).slice(0, HOME_LIMIT);
}

async function latestRanking(period: Period): Promise<PeriodRanking> {
  const db = getSupabase();
  if (!db) {
    const today = todayKst();
    return { date: today, rows: pickSource(fixtureCards(today).filter((r) => r.period === period)) };
  }

  const latest = await db
    .from("v_trending_cards")
    .select("date")
    .eq("period", period)
    .order("date", { ascending: false })
    .limit(1)
    .maybeSingle<{ date: string }>();
  if (latest.error) throw latest.error;
  if (!latest.data) return { date: null, rows: [] };

  const { data, error } = await db
    .from("v_trending_cards")
    .select("*")
    .eq("period", period)
    .eq("date", latest.data.date)
    .order("rank", { ascending: true })
    .limit(HOME_LIMIT * 2);
  if (error) throw error;
  return { date: latest.data.date, rows: pickSource((data ?? []) as TrendingCardRow[]) };
}

export async function getHomeData(): Promise<HomeData> {
  const [daily, weekly, monthly] = await Promise.all(PERIODS.map(latestRanking));
  return { daily: daily!, weekly: weekly!, monthly: monthly! };
}

export interface RepoDetail {
  card: TrendingCardRow;
  todayGain: number | null;
  weekGain: number | null;
  best: { rank: number; date: string } | null;
  snapshots: StarSnapshotRow[];
  skills: SkillRow[];
}

function gainFromSnapshots(snaps: StarSnapshotRow[], days: number): number | null {
  const last = snaps.at(-1);
  if (!last) return null;
  const target = addDays(last.date, -days);
  const prev = snaps.find((s) => s.date === target);
  return prev ? last.stars - prev.stars : null;
}

/** Latest gain for a period, only when the repo is on that period's latest ranking. */
function gainFromCards(cards: TrendingCardRow[], period: Period, latestDate: string | null): number | null {
  if (!latestDate) return null;
  return cards.find((c) => c.period === period && c.date === latestDate)?.stars_gained ?? null;
}

export async function getRepoDetail(fullName: string): Promise<RepoDetail | null> {
  const db = getSupabase();

  if (!db) {
    const today = todayKst();
    const cards = fixtureCards(today).filter((c) => c.full_name === fullName);
    const card = cards.find((c) => c.period === "daily") ?? cards[0];
    if (!card) return null;
    const snapshots = fixtureSnapshots(card.repo_id, today);
    return {
      card,
      todayGain: gainFromCards(cards, "daily", today),
      weekGain: gainFromCards(cards, "weekly", today),
      best: fixtureBestDailyRank(card.repo_id, today),
      snapshots,
      skills: fixtureSkills(card.repo_id),
    };
  }

  const cardsRes = await db
    .from("v_trending_cards")
    .select("*")
    .eq("full_name", fullName)
    .order("date", { ascending: false })
    .limit(30);
  if (cardsRes.error) throw cardsRes.error;
  const cards = (cardsRes.data ?? []) as TrendingCardRow[];
  const card = cards[0];
  if (!card) return null;

  const since = addDays(card.date, -30);
  const [snapRes, skillRes, bestRes, dailyLatest, weeklyLatest] = await Promise.all([
    db.from("star_snapshots").select("date, stars").eq("repo_id", card.repo_id).gte("date", since).order("date"),
    db.from("skills").select("id, path, name, description, kind").eq("repo_id", card.repo_id).order("name"),
    db
      .from("trending_entries")
      .select("rank, date")
      .eq("repo_id", card.repo_id)
      .eq("period", "daily")
      .order("rank", { ascending: true })
      .order("date", { ascending: false })
      .limit(1)
      .maybeSingle<{ rank: number; date: string }>(),
    latestDate("daily"),
    latestDate("weekly"),
  ]);
  if (snapRes.error) throw snapRes.error;
  if (skillRes.error) throw skillRes.error;
  if (bestRes.error) throw bestRes.error;

  const snapshots = (snapRes.data ?? []) as StarSnapshotRow[];
  return {
    card,
    todayGain: gainFromSnapshots(snapshots, 1) ?? gainFromCards(cards, "daily", dailyLatest),
    weekGain: gainFromSnapshots(snapshots, 7) ?? gainFromCards(cards, "weekly", weeklyLatest),
    best: bestRes.data ?? null,
    snapshots,
    skills: (skillRes.data ?? []) as SkillRow[],
  };

  async function latestDate(period: Period): Promise<string | null> {
    const res = await db!
      .from("trending_entries")
      .select("date")
      .eq("period", period)
      .order("date", { ascending: false })
      .limit(1)
      .maybeSingle<{ date: string }>();
    if (res.error) throw res.error;
    return res.data?.date ?? null;
  }
}

/** Repos to pre-render at build time: everything on the current rankings. */
export async function getStaticRepoNames(): Promise<string[]> {
  const home = await getHomeData();
  const names = new Set<string>();
  for (const p of PERIODS) for (const r of home[p].rows) names.add(r.full_name);
  return [...names];
}
