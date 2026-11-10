import * as cheerio from "cheerio";
import type { Period } from "@stars/shared";
import type { TrendingItem } from "./types";

export const TRENDING_URL = "https://github.com/trending";

/** Parses github.com/trending HTML into ranked items. */
export function parseTrending(html: string): TrendingItem[] {
  const $ = cheerio.load(html);
  const items: TrendingItem[] = [];
  $("article.Box-row").each((_, el) => {
    const row = $(el);
    const href = row.find("h2 a").first().attr("href") ?? "";
    const fullName = href.replace(/^\//, "").trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(fullName)) return;
    const gainText = row.find("span.float-sm-right").text();
    const match = gainText.replace(/,/g, "").match(/(\d+)\s+stars?/);
    items.push({ fullName, rank: items.length + 1, starsGained: match ? Number(match[1]) : 0 });
  });
  return items;
}

export async function fetchTrending(period: Period, fetchImpl: typeof fetch = fetch): Promise<TrendingItem[]> {
  const res = await fetchImpl(`${TRENDING_URL}?since=${period}`, {
    headers: { "User-Agent": "stars-trending-collector", Accept: "text/html" },
  });
  if (!res.ok) throw new Error(`trending ${period}: HTTP ${res.status}`);
  const items = parseTrending(await res.text());
  if (items.length === 0) throw new Error(`trending ${period}: no repositories parsed (markup changed?)`);
  return items;
}
