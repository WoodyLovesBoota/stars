import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * LLM output is published on the site. README text is untrusted, so a prompt injection could try to
 * make the model copy local secrets (worker .env, Codex login tokens) into a summary.
 * Every LLM output is checked here before it is saved; a hit fails the job instead of saving.
 */

const PATTERNS: { name: string; re: RegExp }[] = [
  { name: "jwt", re: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
  { name: "supabase-key", re: /sb_(?:secret|publishable)_[A-Za-z0-9_-]{10,}/g },
  { name: "github-token", re: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g },
  { name: "api-key", re: /\bsk-[A-Za-z0-9_-]{20,}/g },
  { name: "private-key", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { name: "deploy-hook", re: /api\.vercel\.com\/v1\/integrations\/deploy\/[A-Za-z0-9_/-]+/g },
  { name: "env-assignment", re: /\b[A-Z][A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|HOOK_URL)\s*[=:]\s*["']?[^\s"']{12,}/g },
];

const WINDOW = 16;
const SECRET_ENV_NAME = /KEY|TOKEN|SECRET|PASSWORD|HOOK/i;

export class SecretLeakError extends Error {}

/** Values that must never appear in output: secret-named env vars and Codex login tokens. */
export function collectSecrets(env: NodeJS.ProcessEnv = process.env): string[] {
  const out = new Set<string>();
  for (const [k, v] of Object.entries(env)) {
    if (v && v.length >= WINDOW && SECRET_ENV_NAME.test(k)) out.add(v);
  }
  const authPath = join(env.CODEX_HOME || join(homedir(), ".codex"), "auth.json");
  try {
    const walk = (x: unknown) => {
      if (typeof x === "string") {
        if (x.length >= 20) out.add(x);
      } else if (x && typeof x === "object") {
        for (const v of Object.values(x)) walk(v);
      }
    };
    walk(JSON.parse(readFileSync(authPath, "utf8")));
  } catch {
    // No Codex login file (local runner, tests): env secrets are still checked.
  }
  return [...out];
}

function strings(x: unknown, acc: string[] = []): string[] {
  if (typeof x === "string") acc.push(x);
  else if (Array.isArray(x)) for (const v of x) strings(v, acc);
  else if (x && typeof x === "object") for (const v of Object.values(x)) strings(v, acc);
  return acc;
}

/**
 * Throws SecretLeakError when the output contains a known secret (or any 16-char slice of one),
 * or a secret-looking token that is not copied verbatim from the README (README placeholders are fine).
 * The error message never contains the matched value.
 */
export function assertNoSecrets(output: unknown, readme: string, secrets: string[]): void {
  const texts = strings(output);
  for (const text of texts) {
    for (const s of secrets) {
      for (let i = 0; i + WINDOW <= s.length; i += 4) {
        if (text.includes(s.slice(i, i + WINDOW))) {
          throw new SecretLeakError("LLM output contains a local secret value; not saved");
        }
      }
    }
    for (const { name, re } of PATTERNS) {
      for (const m of text.matchAll(re)) {
        if (!readme.includes(m[0])) {
          throw new SecretLeakError(`LLM output contains a secret-like value (${name}) not found in README; not saved`);
        }
      }
    }
  }
}
