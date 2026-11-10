import type { Period } from "@stars/shared";

/** Serializable card data passed from the server page to the client board. */
export interface CardVM {
  id: string;
  owner: string;
  name: string;
  href: string;
  category: string | null;
  categoryLabel: string | null;
  tagline: string | null;
  description: string | null;
  language: string | null;
  totalStars: number | null;
  gain: number;
  hot: number;
  dbRank: number;
  prevRank: number | null;
  streakDays: number;
  skillCount: number;
}

export interface PeriodVM {
  date: string | null;
  cards: CardVM[];
}

export type BoardData = Record<Period, PeriodVM>;
