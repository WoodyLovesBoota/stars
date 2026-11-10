/**
 * Builds the "paste into Claude Code" prompt from a fixed template (CLAUDE.md §7.1).
 * The LLM never writes this text; only the values are filled in.
 * Step 2 (confirm before installing) must never be removed.
 */
export interface ClaudeCodePromptInput {
  name: string;
  repoUrl: string;
  /** Install command copied verbatim from the README. Empty when unknown. */
  install?: string | null;
  /** One-line request from before_after.try_prompt. Empty when unknown. */
  tryPrompt?: string | null;
}

export function buildClaudeCodePrompt(input: ClaudeCodePromptInput): string {
  const install = input.install?.trim() ?? "";
  const tryPrompt = input.tryPrompt?.trim() ?? "";

  const step1 = ["1. 먼저 이 레포의 README를 읽고 공식 설치 방법을 확인해줘."];
  if (install) {
    const inline = install.replace(/\s*\n\s*/g, " && ");
    step1.push(`   (참고로 README에 나온 설치 명령은 \`${inline}\` 이야. README와 다르면 README를 따라.)`);
  }

  const step5 = tryPrompt
    ? `5. 확인되면 이 요청으로 한 번 실행해줘: "${tryPrompt}"`
    : "5. 확인되면 README의 기본 사용 예시로 한 번 실행해줘.";

  return [
    `${input.name}을(를) 설치해서 바로 써보고 싶어. 레포: ${input.repoUrl}`,
    "",
    ...step1,
    "2. 설치하기 전에 무엇을 어디에 설치하는지(파일 경로, 실행되는 스크립트, 필요한 권한·키) 요약해서 보여주고 내 확인을 받아.",
    "3. `/plugin` 같은 슬래시 명령이 필요하면 네가 실행하지 말고, 내가 입력할 명령을 정확히 알려줘.",
    "4. 설치가 끝나면 제대로 인식되는지 확인해줘.",
    step5,
  ].join("\n");
}
