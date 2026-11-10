import data from "../categories.json";

export interface Category {
  slug: string;
  label: string;
}

export const CATEGORIES: readonly Category[] = data;

export function categoryLabel(slug: string | null | undefined): string | null {
  if (!slug) return null;
  return CATEGORIES.find((c) => c.slug === slug)?.label ?? null;
}
