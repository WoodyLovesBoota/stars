import { buildClaudeCodePrompt, categoryLabel, classifyOutputSchema, summaryOutputSchema } from "@stars/shared";
import { classifyPrompt, SCHEMA_PATHS, summarizePrompt } from "./prompts";
import { ruleClassify } from "./rules";
import { UsageLimitError, type Job, type LLMRunner, type Readme, type WorkerStore } from "./types";
import { keepIfInReadme } from "./verbatim";
import { assertNoSecrets } from "./leak-guard";

export interface WorkerDeps {
  store: WorkerStore;
  runner: LLMRunner;
  fetchReadme: (fullName: string) => Promise<Readme | null>;
  log?: (msg: string) => void;
  /** Local secret values that must never be saved (see leak-guard.ts). */
  secrets?: string[];
}

export type JobOutcome =
  | { status: "done"; saved: boolean; llm: boolean; note: string }
  | { status: "skipped"; note: string };

/** Processes one claimed job. Throws on failure (caller decides retry/fail). */
export async function processJob(job: Job, deps: WorkerDeps): Promise<JobOutcome> {
  if (job.target_type !== "repo") return { status: "skipped", note: "skill jobs are not supported yet" };

  const repo = await deps.store.getRepo(job.target_id);
  if (!repo) return { status: "skipped", note: "repo not found" };
  const readme = await deps.fetchReadme(repo.full_name);
  const readmeText = readme?.text ?? "";
  const sha = readme?.sha ?? "no-readme";
  const existing = await deps.store.getClassification(repo.id);

  if (job.kind === "classify") {
    if (existing?.method === "manual") {
      if (existing.is_agent_related) await deps.store.enqueueSummarize(repo.id, sha);
      return { status: "skipped", note: "manual classification kept" };
    }

    const rule = ruleClassify({ description: repo.description, topics: repo.topics, readme: readmeText });
    if (rule.clearlyNotAgent) {
      await deps.store.saveClassification({
        repo_id: repo.id,
        is_agent_related: false,
        category: null,
        tags: [],
        confidence: 0.9,
        reason: "에이전트·AI 관련 키워드가 없음",
        method: "rule",
        model: null,
      });
      return { status: "done", saved: false, llm: false, note: "rule: not agent" };
    }

    const raw = await deps.runner.run<unknown>(classifyPrompt(repo, readmeText), SCHEMA_PATHS.classify);
    assertNoSecrets(raw, readmeText, deps.secrets ?? []);
    const out = classifyOutputSchema.parse(raw);
    await deps.store.saveClassification({
      repo_id: repo.id,
      is_agent_related: out.is_agent_related,
      category: out.category,
      tags: out.tags,
      confidence: out.confidence,
      reason: out.reason,
      method: "llm",
      model: deps.runner.model,
    });
    if (out.is_agent_related) await deps.store.enqueueSummarize(repo.id, sha);
    return {
      status: "done",
      saved: out.is_agent_related,
      llm: true,
      note: out.is_agent_related ? `agent / ${out.category ?? "-"}` : "llm: not agent",
    };
  }

  // summarize
  if (!existing?.is_agent_related) return { status: "skipped", note: "not agent-related" };
  if (!readme) return { status: "skipped", note: "no README" };

  const raw = await deps.runner.run<unknown>(
    summarizePrompt(repo, categoryLabel(existing.category), readmeText),
    SCHEMA_PATHS.summary,
  );
  assertNoSecrets(raw, readmeText, deps.secrets ?? []);
  const out = summaryOutputSchema.parse(raw);
  const install = keepIfInReadme(out.install, readmeText);
  const example = keepIfInReadme(out.example, readmeText);
  const name = repo.full_name.split("/")[1] ?? repo.full_name;

  await deps.store.saveSummary({
    target_type: "repo",
    target_id: repo.id,
    lang: "ko",
    tagline: out.tagline.trim(),
    what: out.what.trim(),
    why_trending: out.why_trending.trim(),
    install,
    usage: out.usage.map((u) => u.trim()).filter(Boolean),
    example,
    before_after: out.before_after,
    claude_code_prompt: buildClaudeCodePrompt({
      name,
      repoUrl: `https://github.com/${repo.full_name}`,
      install,
      tryPrompt: out.before_after?.try_prompt,
    }),
    source_sha: sha,
    model: deps.runner.model,
  });
  const dropped = [out.install && !install && "install", out.example && !example && "example"].filter(Boolean);
  return { status: "done", saved: true, llm: true, note: dropped.length ? `summary (dropped non-verbatim ${dropped.join(", ")})` : "summary" };
}

export interface RunOptions {
  /** Max LLM calls per KST day. */
  dailyLimit: number;
  /** Max jobs handled in this run. */
  maxJobs: number;
  /** Start of today in KST as ISO timestamp. */
  dayStartIso: string;
}

export interface RunResult {
  processed: number;
  done: number;
  skipped: number;
  failed: number;
  llmCalls: number;
  saved: number;
  stoppedBy: "empty" | "daily-limit" | "max-jobs" | "usage-limit";
}

export async function runOnce(deps: WorkerDeps, opts: RunOptions): Promise<RunResult> {
  const log = deps.log ?? console.log;
  const result: RunResult = { processed: 0, done: 0, skipped: 0, failed: 0, llmCalls: 0, saved: 0, stoppedBy: "empty" };
  const usedToday = await deps.store.countLlmCallsSince(opts.dayStartIso);
  const seen: number[] = [];
  log(`LLM calls today: ${usedToday}/${opts.dailyLimit}`);

  while (true) {
    if (usedToday + result.llmCalls >= opts.dailyLimit) {
      result.stoppedBy = "daily-limit";
      break;
    }
    if (result.processed >= opts.maxJobs) {
      result.stoppedBy = "max-jobs";
      break;
    }
    const job = await deps.store.claimJob(seen);
    if (!job) break;
    seen.push(job.id);
    result.processed++;
    const label = `#${job.id} ${job.kind} ${job.target_id}`;

    try {
      const out = await processJob(job, deps);
      if (out.status === "skipped") {
        result.skipped++;
        await deps.store.finishJob(job.id, "skipped", out.note);
      } else {
        result.done++;
        if (out.llm) result.llmCalls++;
        if (out.saved) result.saved++;
        await deps.store.finishJob(job.id, "done");
      }
      log(`${label}: ${out.status} (${out.note})`);
    } catch (e) {
      if (e instanceof UsageLimitError) {
        await deps.store.releaseJob(job);
        log(`${label}: usage limit, stopping (${e.message})`);
        result.stoppedBy = "usage-limit";
        break;
      }
      const msg = e instanceof Error ? e.message : String(e);
      result.failed++;
      // A failed LLM call still counts toward the daily budget.
      result.llmCalls++;
      await deps.store.failJob(job, msg.slice(0, 1000));
      log(`${label}: failed (attempt ${job.attempts}) ${msg.slice(0, 300)}`);
    }
  }
  return result;
}
