import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { classifyOutputSchema, summaryOutputSchema } from "@stars/shared";
import { classifyPrompt, SCHEMA_PATHS, summarizePrompt } from "../src/prompts";
import { planReclassify } from "../src/reclassify";
import { ruleClassify } from "../src/rules";
import { codexArgs, sanitizedEnv } from "../src/runners/codex";
import { keepIfInReadme } from "../src/verbatim";

describe("ruleClassify", () => {
  it("clears repos with no AI terms", () => {
    expect(ruleClassify({ description: "A fast JSON parser for Rust", topics: ["json", "parser"], readme: "# fastjson\nParse JSON quickly." }).clearlyNotAgent).toBe(true);
  });
  it("sends agent repos to the LLM", () => {
    const r = ruleClassify({ description: "MCP server for Postgres", topics: [], readme: "" });
    expect(r.clearlyNotAgent).toBe(false);
    expect(r.agentHits).toBeGreaterThan(0);
  });
  it("sends AI-ish repos to the LLM even without agent terms", () => {
    expect(ruleClassify({ description: "LLM inference server", topics: [], readme: "" }).clearlyNotAgent).toBe(false);
  });
  it("sends agent-ready tools to the LLM", () => {
    expect(ruleClassify({ description: "A design system that is fully customizable and agent ready", topics: [], readme: "" }).clearlyNotAgent).toBe(false);
    expect(ruleClassify({ description: "Component docs", topics: [], readme: "We ship an AGENTS.md and llms.txt." }).clearlyNotAgent).toBe(false);
  });
  it("only looks at the README head", () => {
    const readme = "x".repeat(5000) + " autonomous agent";
    expect(ruleClassify({ description: null, topics: null, readme }).clearlyNotAgent).toBe(true);
  });
});

describe("keepIfInReadme", () => {
  const readme = "## Install\r\n\r\n```bash\r\nnpm install -g tool   \r\ntool login\r\n```\r\n";
  it("keeps verbatim blocks across line-ending differences", () => {
    expect(keepIfInReadme("npm install -g tool\ntool login", readme)).toBe("npm install -g tool\ntool login");
  });
  it("keeps lines that each appear in the README", () => {
    expect(keepIfInReadme("tool login\nnpm install -g tool", readme)).toBe("tool login\nnpm install -g tool");
  });
  it("drops invented commands", () => {
    expect(keepIfInReadme("pip install tool", readme)).toBe("");
    expect(keepIfInReadme("npm install -g tool\nbrew install tool", readme)).toBe("");
  });
  it("returns empty for empty input", () => {
    expect(keepIfInReadme("  ", readme)).toBe("");
  });
});

describe("schemas", () => {
  const classifyJson = JSON.parse(readFileSync(SCHEMA_PATHS.classify, "utf8"));
  const summaryJson = JSON.parse(readFileSync(SCHEMA_PATHS.summary, "utf8"));

  it("JSON schemas require every property (structured output strict mode)", () => {
    for (const s of [classifyJson, summaryJson]) {
      expect(s.additionalProperties).toBe(false);
      expect([...s.required].sort()).toEqual(Object.keys(s.properties).sort());
    }
  });

  it("zod accepts schema-shaped output and normalizes classify fields", () => {
    const out = classifyOutputSchema.parse({ is_agent_related: true, category: "made-up", tags: [" CLI ", "", "a", "b", "c", "d", "e"], confidence: 1.4, reason: "r" });
    expect(out.category).toBeNull();
    expect(out.tags).toEqual(["cli", "a", "b", "c", "d"]);
    expect(out.confidence).toBe(1);
    expect(classifyOutputSchema.parse({ is_agent_related: false, category: "coding-agent", tags: [], confidence: 0.5, reason: "r" }).category).toBeNull();
  });

  it("zod rejects malformed summaries", () => {
    expect(() => summaryOutputSchema.parse({ tagline: "", what: "x" })).toThrow();
    expect(summaryOutputSchema.parse({ tagline: "t", what: "w", why_trending: "", install: "", usage: [], example: "", before_after: null }).before_after).toBeNull();
  });
});

describe("prompts", () => {
  const repo = { full_name: "a/b", description: null, topics: ["mcp"], language: "Go" };
  it("fills every placeholder", () => {
    for (const p of [classifyPrompt(repo, "README"), summarizePrompt(repo, "MCP 서버", "README")]) {
      expect(p).not.toMatch(/\{\{\w+\}\}/);
      expect(p).toContain("a/b");
    }
    expect(classifyPrompt(repo, "")).toContain("- mcp-server: MCP 서버");
  });
  it("clips long READMEs", () => {
    expect(classifyPrompt(repo, "x".repeat(20000)).length).toBeLessThan(12000);
  });
});

describe("codex runner", () => {
  it("builds the exec arguments", () => {
    expect(codexArgs("/s.json", "/o.json", "/w")).toEqual([
      "exec", "--skip-git-repo-check", "--ephemeral", "--sandbox", "read-only", "--color", "never",
      "-C", "/w", "--output-schema", "/s.json", "-o", "/o.json", "-",
    ]);
    expect(codexArgs("/s", "/o", "/w", "gpt-x")).toContain("gpt-x");
  });
  it("passes only allowlisted variables (no secrets, no API keys)", () => {
    const env = sanitizedEnv({
      PATH: "/bin",
      HOME: "/h",
      OPENAI_API_KEY: "k",
      CODEX_API_KEY: "k2",
      SUPABASE_SERVICE_ROLE_KEY: "srk",
      SUPABASE_URL: "u",
      VERCEL_DEPLOY_HOOK_URL: "hook",
      GH_TOKEN: "t",
    });
    expect(env).toEqual({ PATH: "/bin", HOME: "/h" });
  });
});

describe("planReclassify", () => {
  it("resets the latest classify job of non-agent, non-manual repos only", () => {
    const plan = planReclassify(
      [
        { repo_id: "a", is_agent_related: false, method: "llm" },
        { repo_id: "b", is_agent_related: false, method: "rule" },
        { repo_id: "c", is_agent_related: false, method: "manual" },
        { repo_id: "d", is_agent_related: true, method: "llm" },
        { repo_id: "e", is_agent_related: false, method: "llm" },
      ],
      [
        { id: 1, target_id: "a" },
        { id: 7, target_id: "a" },
        { id: 3, target_id: "b" },
        { id: 4, target_id: "c" },
        { id: 5, target_id: "d" },
      ],
    );
    expect(plan.resetJobIds).toEqual([7, 3]);
    expect(plan.insertRepoIds).toEqual(["e"]);
  });
});
