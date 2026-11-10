import { z } from "zod";
import { CATEGORIES } from "./categories";

const slugs = CATEGORIES.map((c) => c.slug);

/** Re-validates `schemas/classify.schema.json` output. */
export const classifyOutputSchema = z
  .object({
    is_agent_related: z.boolean(),
    category: z.string().nullable(),
    tags: z.array(z.string()),
    confidence: z.number(),
    reason: z.string(),
  })
  .transform((v) => ({
    ...v,
    category: v.is_agent_related && v.category && slugs.includes(v.category) ? v.category : null,
    tags: v.tags.map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 5),
    confidence: Math.min(1, Math.max(0, v.confidence)),
  }));
export type ClassifyOutput = z.output<typeof classifyOutputSchema>;

/** Re-validates `schemas/summary.schema.json` output. */
export const summaryOutputSchema = z.object({
  tagline: z.string().min(1),
  what: z.string().min(1),
  why_trending: z.string(),
  install: z.string(),
  usage: z.array(z.string()),
  example: z.string(),
  before_after: z
    .object({
      scenario: z.string().min(1),
      before: z.string().min(1),
      after: z.string().min(1),
      try_prompt: z.string(),
    })
    .nullable(),
});
export type SummaryOutput = z.output<typeof summaryOutputSchema>;
