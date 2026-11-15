/**
 * Stage 1 rule classifier (CLAUDE.md §7): keyword score over topics, description and the
 * start of the README. Only a clear "no AI at all" ends here; everything else goes to the LLM.
 */
const AGENT_TERMS = [
  /\bagents?\b/, /\bagentic\b/, /\bmcp\b/, /model context protocol/, /claude[\s-]?code/, /\bcodex\b/,
  /\bcopilot\b/, /\bcursor\b/, /skill\.md/, /\bsub-?agents?\b/, /multi-?agent/, /\bautonomous\b/,
  /\blangchain\b/, /\blanggraph\b/, /\bcrewai\b/, /\bautogen\b/, /computer[\s-]use/, /\btool[\s-]?calling\b/,
  /agents\.md/, /llms\.txt/, /\b(ai|llm)[\s-](friendly|native|ready)\b/, /\bai assistants?\b/,
];
const AI_TERMS = [
  /\bllms?\b/, /\bgpt/, /\bopenai\b/, /\banthropic\b/, /\bclaude\b/, /\bgemini\b/, /\bai\b/,
  /\bprompts?\b/, /\brag\b/, /\bchatbot/, /\bmachine learning\b/, /\bdeep learning\b/, /\bollama\b/,
  /\bneural\b/, /\bembeddings?\b/, /인공지능/, /에이전트/,
];

export const README_HEAD_CHARS = 3000;

export interface RuleInput {
  description: string | null;
  topics: string[] | null;
  readme: string;
}

export interface RuleResult {
  agentHits: number;
  aiHits: number;
  /** true → definitely not agent-related, skip the LLM. */
  clearlyNotAgent: boolean;
}

export function ruleClassify(input: RuleInput): RuleResult {
  const text = [input.description ?? "", (input.topics ?? []).join(" "), input.readme.slice(0, README_HEAD_CHARS)]
    .join("\n")
    .toLowerCase();
  const agentHits = AGENT_TERMS.filter((re) => re.test(text)).length;
  const aiHits = AI_TERMS.filter((re) => re.test(text)).length;
  return { agentHits, aiHits, clearlyNotAgent: agentHits === 0 && aiHits === 0 };
}
