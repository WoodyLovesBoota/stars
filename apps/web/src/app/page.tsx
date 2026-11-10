import { categoryLabel, type TrendingCardRow } from "@stars/shared";
import { SiteHeader } from "@/components/SiteHeader";
import { TrendBoard } from "@/components/TrendBoard";
import type { BoardData, CardVM } from "@/components/types";
import { getHomeData, PERIODS } from "@/lib/data";
import { splitFullName, todayKst } from "@/lib/format";

export const revalidate = 3600;

function toCard(r: TrendingCardRow): CardVM {
  const { owner, name } = splitFullName(r.full_name);
  const gain = r.stars_gained ?? 0;
  return {
    id: r.repo_id,
    owner,
    name,
    href: `/repo/${owner}/${name}`,
    category: r.category,
    categoryLabel: categoryLabel(r.category),
    tagline: r.tagline,
    description: r.description,
    language: r.language,
    totalStars: r.total_stars,
    gain,
    hot: r.hot_score ?? 0,
    dbRank: r.rank,
    prevRank: r.prev_rank,
    streakDays: r.streak_days,
    skillCount: r.skill_count,
  };
}

export default async function HomePage() {
  const home = await getHomeData();
  const data = Object.fromEntries(
    PERIODS.map((p) => [p, { date: home[p].date, cards: home[p].rows.map(toCard) }]),
  ) as BoardData;

  return (
    <>
      <SiteHeader />
      <main>
        <h1 className="visually-hidden">오늘의 AI 에이전트 랭킹</h1>
        <TrendBoard data={data} today={todayKst()} />
      </main>
    </>
  );
}
