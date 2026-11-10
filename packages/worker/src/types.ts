export interface LLMRunner {
  /** 'codex' | 'local' */
  name: string;
  /** Model label stored with results. */
  model: string;
  /** Returns parsed JSON matching the schema file. Callers re-validate with zod. */
  run<T>(prompt: string, schemaPath: string): Promise<T>;
}

/** Thrown when the LLM provider reports a usage/rate limit: stop the run, keep the job pending. */
export class UsageLimitError extends Error {}

export interface Job {
  id: number;
  kind: "classify" | "summarize";
  target_type: "repo" | "skill";
  target_id: string;
  source_sha: string | null;
  attempts: number;
}

export interface RepoRecord {
  id: string;
  full_name: string;
  description: string | null;
  topics: string[] | null;
  language: string | null;
}

export interface ClassificationRecord {
  repo_id: string;
  is_agent_related: boolean;
  category: string | null;
  tags: string[];
  confidence: number | null;
  reason: string | null;
  method: "rule" | "llm" | "manual";
  model: string | null;
}

export interface SummaryRecord {
  target_type: "repo";
  target_id: string;
  lang: "ko";
  tagline: string;
  what: string;
  why_trending: string;
  install: string;
  usage: string[];
  example: string;
  before_after: { scenario: string; before: string; after: string; try_prompt: string } | null;
  claude_code_prompt: string;
  source_sha: string;
  model: string;
}

export interface Readme {
  text: string;
  sha: string;
}

export interface WorkerStore {
  /** Atomically claims the next pending job not in `excludeIds` (marks it running, attempts + 1). */
  claimJob(excludeIds: number[]): Promise<Job | null>;
  getRepo(id: string): Promise<RepoRecord | null>;
  getClassification(repoId: string): Promise<ClassificationRecord | null>;
  saveClassification(row: ClassificationRecord): Promise<void>;
  saveSummary(row: SummaryRecord): Promise<void>;
  enqueueSummarize(repoId: string, sourceSha: string): Promise<void>;
  finishJob(id: number, status: "done" | "skipped", note?: string): Promise<void>;
  /** Failure: back to pending, or failed once attempts reach the max. */
  failJob(job: Job, error: string): Promise<void>;
  /** Undo a claim without counting it as an attempt (usage limit hit). */
  releaseJob(job: Job): Promise<void>;
  /** LLM calls made since the given ISO timestamp (llm classifications + summaries). */
  countLlmCallsSince(iso: string): Promise<number>;
}
