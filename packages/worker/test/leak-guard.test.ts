import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assertNoSecrets, collectSecrets, SecretLeakError } from "../src/leak-guard";

const SERVICE_KEY = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.c2lnbmF0dXJlLXZhbHVlLWhlcmU";
const HOOK = "https://api.vercel.com/v1/integrations/deploy/prj_abc123/hookSecret999";

describe("assertNoSecrets", () => {
  it("passes normal summaries", () => {
    expect(() => assertNoSecrets({ tagline: "코딩 에이전트", usage: ["npm i x"] }, "# x", [SERVICE_KEY])).not.toThrow();
  });

  it("blocks a known secret, whole or partial, in any nested field", () => {
    expect(() => assertNoSecrets({ what: `키: ${SERVICE_KEY}` }, "", [SERVICE_KEY])).toThrow(SecretLeakError);
    expect(() => assertNoSecrets({ before_after: { after: SERVICE_KEY.slice(20, 50) } }, "", [SERVICE_KEY])).toThrow(SecretLeakError);
    expect(() => assertNoSecrets({ usage: ["x", HOOK.slice(30)] }, "", [HOOK])).toThrow(SecretLeakError);
  });

  it("blocks a known secret even if the README contains it", () => {
    expect(() => assertNoSecrets({ what: SERVICE_KEY }, SERVICE_KEY, [SERVICE_KEY])).toThrow(SecretLeakError);
  });

  it("blocks secret-looking tokens that are not in the README", () => {
    for (const leak of [
      "eyJabcdefghijklmn.eyJopqrstuvwxyz12",
      "sb_secret_abcdefghijklmnop",
      "ghp_abcdefghijklmnopqrstuvwxyz0123",
      "sk-abcdefghijklmnopqrstuvwx",
      "-----BEGIN OPENSSH PRIVATE KEY-----",
      HOOK,
      "SUPABASE_SERVICE_ROLE_KEY=abcdefghijklmnop",
    ]) {
      expect(() => assertNoSecrets({ what: leak }, "# readme", []), leak).toThrow(SecretLeakError);
    }
  });

  it("allows placeholders copied verbatim from the README", () => {
    const readme = "export OPENAI_API_KEY=sk-your-key-goes-here-xxxxxxxx";
    expect(() => assertNoSecrets({ install: readme }, readme, [])).not.toThrow();
  });

  it("does not echo the secret in the error message", () => {
    try {
      assertNoSecrets({ what: SERVICE_KEY }, "", [SERVICE_KEY]);
    } catch (e) {
      expect(String((e as Error).message)).not.toContain(SERVICE_KEY.slice(0, 16));
    }
  });
});

describe("collectSecrets", () => {
  it("collects secret-named env values and Codex login tokens", () => {
    const home = mkdtempSync(join(tmpdir(), "codex-home-"));
    writeFileSync(join(home, "auth.json"), JSON.stringify({ tokens: { access_token: "a".repeat(40), refresh_token: "r".repeat(30) }, short: "x" }));
    const secrets = collectSecrets({
      CODEX_HOME: home,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
      VERCEL_DEPLOY_HOOK_URL: HOOK,
      SUPABASE_URL: "https://example.supabase.co",
      GH_TOKEN: "short",
    });
    expect(secrets).toEqual(expect.arrayContaining([SERVICE_KEY, HOOK, "a".repeat(40), "r".repeat(30)]));
    expect(secrets).not.toContain("https://example.supabase.co");
    expect(secrets).not.toContain("short");
  });
});
