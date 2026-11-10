import { describe, expect, it } from "vitest";
import { buildClaudeCodePrompt } from "./claude-code-prompt";

const base = { name: "terminal-pilot", repoUrl: "https://github.com/devloop/terminal-pilot" };

describe("buildClaudeCodePrompt", () => {
  it("fills every value", () => {
    const out = buildClaudeCodePrompt({ ...base, install: "npm i -g terminal-pilot", tryPrompt: "#482 고쳐줘" });
    expect(out).toContain("terminal-pilot을(를) 설치해서 바로 써보고 싶어. 레포: https://github.com/devloop/terminal-pilot");
    expect(out).toContain("`npm i -g terminal-pilot`");
    expect(out).toContain('5. 확인되면 이 요청으로 한 번 실행해줘: "#482 고쳐줘"');
  });

  it("drops the install hint when install is empty", () => {
    const out = buildClaudeCodePrompt({ ...base, install: "  " });
    expect(out).not.toContain("참고로 README에 나온 설치 명령");
  });

  it("falls back to the README example when try_prompt is empty", () => {
    const out = buildClaudeCodePrompt({ ...base, tryPrompt: null });
    expect(out).toContain("5. 확인되면 README의 기본 사용 예시로 한 번 실행해줘.");
  });

  it("always keeps the confirm-before-install step", () => {
    for (const input of [base, { ...base, install: "x", tryPrompt: "y" }]) {
      expect(buildClaudeCodePrompt(input)).toContain("2. 설치하기 전에 무엇을 어디에 설치하는지");
    }
  });

  it("joins multi-line install commands onto one line", () => {
    const out = buildClaudeCodePrompt({ ...base, install: "npm i -g tp\ntp login" });
    expect(out).toContain("`npm i -g tp && tp login`");
  });
});
