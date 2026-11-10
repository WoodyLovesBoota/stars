import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { CATEGORIES } from "@stars/shared";

const require = createRequire(import.meta.url);
const SHARED_DIR = dirname(require.resolve("@stars/shared/categories.json"));

export const SCHEMA_PATHS = {
  classify: join(SHARED_DIR, "schemas/classify.schema.json"),
  summary: join(SHARED_DIR, "schemas/summary.schema.json"),
};

const TEMPLATES = {
  classify: readFileSync(join(SHARED_DIR, "prompts/classify.md"), "utf8"),
  summarize: readFileSync(join(SHARED_DIR, "prompts/summarize.md"), "utf8"),
};

/** Max README characters sent to the model. */
export const README_PROMPT_CHARS = { classify: 6000, summarize: 30000 };

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, k: string) => values[k] ?? "");
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}\n…(이하 생략)` : text;
}

export interface PromptRepo {
  full_name: string;
  description: string | null;
  topics: string[] | null;
  language: string | null;
}

export function classifyPrompt(repo: PromptRepo, readme: string): string {
  return fill(TEMPLATES.classify, {
    categories: CATEGORIES.map((c) => `- ${c.slug}: ${c.label}`).join("\n"),
    full_name: repo.full_name,
    description: repo.description ?? "(없음)",
    topics: (repo.topics ?? []).join(", ") || "(없음)",
    language: repo.language ?? "(없음)",
    readme: clip(readme, README_PROMPT_CHARS.classify),
  });
}

export function summarizePrompt(repo: PromptRepo, categoryLabel: string | null, readme: string): string {
  return fill(TEMPLATES.summarize, {
    full_name: repo.full_name,
    description: repo.description ?? "(없음)",
    category: categoryLabel ?? "(없음)",
    readme: clip(readme, README_PROMPT_CHARS.summarize),
  });
}
