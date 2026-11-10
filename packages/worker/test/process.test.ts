import { describe, expect, it } from "vitest";
import { processJob, runOnce } from "../src/process";
import { UsageLimitError, type ClassificationRecord, type Job, type LLMRunner, type RepoRecord, type SummaryRecord, type WorkerStore } from "../src/types";

const README = "# terminal-pilot\nAn autonomous coding agent.\n\n## Install\n```\nnpm install -g terminal-pilot\n```\n\n## Example\n```\n$ tp run #482\n```\n";

class FakeStore implements WorkerStore {
  jobs: (Job & { status: string; error?: string })[] = [];
  repos = new Map<string, RepoRecord>();
  classes = new Map<string, ClassificationRecord>();
  sums: SummaryRecord[] = [];
  llmToday = 0;
  private nextId = 1;

  add(kind: Job["kind"], target: string) {
    this.jobs.push({ id: this.nextId++, kind, target_type: "repo", target_id: target, source_sha: "s", attempts: 0, status: "pending" });
  }
  async claimJob(exclude: number[]) {
    const j = this.jobs.find((x) => x.status === "pending" && !exclude.includes(x.id));
    if (!j) return null;
    j.status = "running";
    j.attempts++;
    return { ...j };
  }
  async getRepo(id: string) {
    return this.repos.get(id) ?? null;
  }
  async getClassification(id: string) {
    return this.classes.get(id) ?? null;
  }
  async saveClassification(row: ClassificationRecord) {
    if (this.classes.get(row.repo_id)?.method === "manual") return;
    this.classes.set(row.repo_id, row);
  }
  async saveSummary(row: SummaryRecord) {
    this.sums.push(row);
  }
  async enqueueSummarize(repoId: string) {
    if (!this.jobs.some((j) => j.kind === "summarize" && j.target_id === repoId)) this.add("summarize", repoId);
  }
  async finishJob(id: number, status: "done" | "skipped", note?: string) {
    Object.assign(this.jobs.find((j) => j.id === id)!, { status, error: note });
  }
  async failJob(job: Job, error: string) {
    Object.assign(this.jobs.find((j) => j.id === job.id)!, { status: job.attempts >= 3 ? "failed" : "pending", error });
  }
  async releaseJob(job: Job) {
    Object.assign(this.jobs.find((j) => j.id === job.id)!, { status: "pending", attempts: job.attempts - 1 });
  }
  async countLlmCallsSince() {
    return this.llmToday;
  }
}

function runner(responses: Record<string, unknown | Error>): LLMRunner & { calls: string[] } {
  const calls: string[] = [];
  return {
    name: "fake",
    model: "fake-model",
    calls,
    async run<T>(_prompt: string, schemaPath: string) {
      const key = schemaPath.includes("classify") ? "classify" : "summary";
      calls.push(key);
      const r = responses[key];
      if (r instanceof Error) throw r;
      return r as T;
    },
  };
}

const CLASSIFY_AGENT = { is_agent_related: true, category: "coding-agent", tags: ["cli"], confidence: 0.9, reason: "코딩 에이전트" };
const SUMMARY = {
  tagline: "터미널 코딩 에이전트",
  what: "이슈를 PR로 만들어요.",
  why_trending: "인기예요.",
  install: "npm install -g terminal-pilot",
  usage: ["`tp run`으로 실행해요."],
  example: "pip install made-up",
  before_after: { scenario: "s", before: "b", after: "a", try_prompt: "#482 고쳐줘" },
};

function setup() {
  const store = new FakeStore();
  store.repos.set("R1", { id: "R1", full_name: "devloop/terminal-pilot", description: "coding agent", topics: ["ai-agent"], language: "TS" });
  store.repos.set("R2", { id: "R2", full_name: "x/jsonfast", description: "Fast JSON parser", topics: ["json"], language: "Rust" });
  const fetchReadme = async (n: string) => (n === "x/jsonfast" ? { text: "# jsonfast\nParse JSON.", sha: "j" } : { text: README, sha: "sha-r1" });
  return { store, fetchReadme };
}

const opts = { dailyLimit: 50, maxJobs: 30, dayStartIso: "2026-11-10T00:00:00+09:00" };

describe("runOnce", () => {
  it("classifies, chains summarize, and keeps only verbatim install/example", async () => {
    const { store, fetchReadme } = setup();
    store.add("classify", "R1");
    store.add("classify", "R2");
    const r = runner({ classify: CLASSIFY_AGENT, summary: SUMMARY });
    const res = await runOnce({ store, runner: r, fetchReadme, log: () => {} }, opts);

    expect(r.calls).toEqual(["classify", "summary"]); // R2 handled by rules, no LLM
    expect(store.classes.get("R2")).toMatchObject({ is_agent_related: false, method: "rule" });
    expect(store.classes.get("R1")).toMatchObject({ is_agent_related: true, category: "coding-agent", method: "llm", model: "fake-model" });
    const s = store.sums[0]!;
    expect(s.install).toBe("npm install -g terminal-pilot");
    expect(s.example).toBe(""); // not in README
    expect(s.source_sha).toBe("sha-r1");
    expect(s.claude_code_prompt).toContain("`npm install -g terminal-pilot`");
    expect(s.claude_code_prompt).toContain('"#482 고쳐줘"');
    expect(res).toMatchObject({ processed: 3, done: 3, llmCalls: 2, saved: 2, stoppedBy: "empty" });
  });

  it("never overwrites a manual classification", async () => {
    const { store, fetchReadme } = setup();
    store.classes.set("R1", { repo_id: "R1", is_agent_related: true, category: "research", tags: [], confidence: 1, reason: "m", method: "manual", model: null });
    store.add("classify", "R1");
    const r = runner({ classify: { ...CLASSIFY_AGENT, category: "coding-agent" }, summary: SUMMARY });
    await runOnce({ store, runner: r, fetchReadme, log: () => {} }, opts);
    expect(store.classes.get("R1")!.category).toBe("research");
    expect(r.calls).toEqual(["summary"]);
    expect(store.jobs[0]!.status).toBe("skipped");
  });

  it("retries failures and marks failed after 3 attempts", async () => {
    const { store, fetchReadme } = setup();
    store.add("classify", "R1");
    const r = runner({ classify: new Error("boom") });
    for (let i = 0; i < 3; i++) await runOnce({ store, runner: r, fetchReadme, log: () => {} }, { ...opts, maxJobs: 1 });
    expect(store.jobs[0]).toMatchObject({ status: "failed", attempts: 3, error: "boom" });
  });

  it("rejects invalid LLM output via zod", async () => {
    const { store, fetchReadme } = setup();
    store.add("classify", "R1");
    await runOnce({ store, runner: runner({ classify: { is_agent_related: "yes" } }), fetchReadme, log: () => {} }, opts);
    expect(store.classes.has("R1")).toBe(false);
    expect(store.jobs[0]!.status).toBe("pending");
  });

  it("stops on usage limit and releases the job", async () => {
    const { store, fetchReadme } = setup();
    store.add("classify", "R1");
    const res = await runOnce({ store, runner: runner({ classify: new UsageLimitError("limit") }), fetchReadme, log: () => {} }, opts);
    expect(res.stoppedBy).toBe("usage-limit");
    expect(store.jobs[0]).toMatchObject({ status: "pending", attempts: 0 });
  });

  it("respects the daily LLM limit", async () => {
    const { store, fetchReadme } = setup();
    store.llmToday = 50;
    store.add("classify", "R1");
    const res = await runOnce({ store, runner: runner({}), fetchReadme, log: () => {} }, opts);
    expect(res).toMatchObject({ processed: 0, stoppedBy: "daily-limit" });
  });
});

describe("processJob", () => {
  it("skips summarize for non-agent repos and missing README", async () => {
    const { store } = setup();
    const job: Job = { id: 1, kind: "summarize", target_type: "repo", target_id: "R1", source_sha: "s", attempts: 1 };
    const deps = { store, runner: runner({}), fetchReadme: async () => null };
    expect(await processJob(job, deps)).toMatchObject({ status: "skipped", note: "not agent-related" });
    store.classes.set("R1", { repo_id: "R1", is_agent_related: true, category: null, tags: [], confidence: 1, reason: "", method: "llm", model: null });
    expect(await processJob(job, deps)).toMatchObject({ status: "skipped", note: "no README" });
  });
});
