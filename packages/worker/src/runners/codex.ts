import { spawn } from "node:child_process";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { UsageLimitError, type LLMRunner } from "../types";

const USAGE_LIMIT = /usage limit|rate limit|quota|too many requests|429/i;
/**
 * Only these variables reach `codex exec`. README text is untrusted input (prompt injection),
 * so the child must never see worker secrets (SUPABASE_SERVICE_ROLE_KEY, VERCEL_DEPLOY_HOOK_URL, GH_TOKEN)
 * or API keys (ChatGPT OAuth login only, CLAUDE.md §1).
 */
const ALLOWED_ENV = [
  "PATH", "HOME", "USER", "LOGNAME", "SHELL", "TMPDIR", "TERM",
  "LANG", "LC_ALL", "LC_CTYPE",
  "CODEX_HOME",
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "http_proxy", "https_proxy", "no_proxy",
  "SSL_CERT_FILE", "SSL_CERT_DIR", "NODE_EXTRA_CA_CERTS",
];

export interface CodexRunnerOptions {
  /** Scratch directory for prompts/outputs and the agent's working root. */
  workDir: string;
  model?: string;
  timeoutMs?: number;
  bin?: string;
  spawnImpl?: typeof spawn;
}

/** Arguments for `codex exec`; exported for tests. */
export function codexArgs(schemaPath: string, outFile: string, workDir: string, model?: string): string[] {
  return [
    "exec",
    "--skip-git-repo-check",
    "--ephemeral",
    "--sandbox", "read-only",
    "--color", "never",
    "-C", workDir,
    ...(model ? ["-m", model] : []),
    "--output-schema", schemaPath,
    "-o", outFile,
    "-",
  ];
}

/** Allowlisted environment for the codex child; everything else (secrets, API keys) is dropped. */
export function sanitizedEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const k of ALLOWED_ENV) if (env[k] !== undefined) out[k] = env[k];
  return out;
}

let seq = 0;

export function createCodexRunner(opts: CodexRunnerOptions): LLMRunner {
  const timeoutMs = opts.timeoutMs ?? 10 * 60 * 1000;
  const doSpawn = opts.spawnImpl ?? spawn;

  return {
    name: "codex",
    model: opts.model ? `codex:${opts.model}` : "codex",
    async run<T>(prompt: string, schemaPath: string): Promise<T> {
      await mkdir(opts.workDir, { recursive: true });
      const outFile = join(opts.workDir, `out-${process.pid}-${++seq}.json`);
      try {
        const { code, stderr } = await new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
          const child = doSpawn(opts.bin ?? "codex", codexArgs(schemaPath, outFile, opts.workDir, opts.model), {
            cwd: opts.workDir,
            env: sanitizedEnv(process.env),
            stdio: ["pipe", "pipe", "pipe"],
          });
          let stderr = "";
          let stdout = "";
          child.stdout?.on("data", (d) => (stdout += String(d)));
          child.stderr?.on("data", (d) => (stderr += String(d)));
          const timer = setTimeout(() => {
            child.kill("SIGTERM");
            reject(new Error(`codex exec timed out after ${timeoutMs}ms`));
          }, timeoutMs);
          child.on("error", (e) => {
            clearTimeout(timer);
            reject(e);
          });
          child.on("close", (code) => {
            clearTimeout(timer);
            resolve({ code, stderr: `${stderr}\n${stdout}`.slice(-4000) });
          });
          child.stdin?.end(prompt);
        });

        if (code !== 0) {
          if (USAGE_LIMIT.test(stderr)) throw new UsageLimitError(`codex usage limit: ${stderr.trim().slice(-300)}`);
          throw new Error(`codex exec exited ${code}: ${stderr.trim().slice(-500)}`);
        }
        const raw = (await readFile(outFile, "utf8")).trim();
        try {
          return JSON.parse(raw) as T;
        } catch {
          throw new Error(`codex output is not JSON: ${raw.slice(0, 200)}`);
        }
      } finally {
        await rm(outFile, { force: true });
      }
    },
  };
}
