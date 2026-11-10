import { buildClaudeCodePrompt, type Period, type SkillRow, type StarSnapshotRow, type TrendingCardRow } from "@stars/shared";
import { addDays } from "./format";

/**
 * Sample data for local development when SUPABASE_URL / SUPABASE_ANON_KEY are not set.
 * Repos are fictional (taken from the Design canvas mockups).
 */

interface FixtureRepo {
  fullName: string;
  category: string;
  tagline: string | null;
  description: string;
  total: number;
  lang: string;
  rank: Record<Period, number>;
  prevRank: number | null;
  streak: number;
  skills: number;
  gain: Record<Period, number>;
}

const REPOS: FixtureRepo[] = [
  { fullName: "devloop/terminal-pilot", category: "coding-agent", tagline: "터미널에서 이슈를 읽고 PR까지 만들어 주는 코딩 에이전트", description: "Terminal coding agent that turns issues into PRs.", total: 24100, lang: "TypeScript", rank: { daily: 4, weekly: 2, monthly: 2 }, prevRank: 7, streak: 5, skills: 4, gain: { daily: 1240, weekly: 5870, monthly: 18200 } },
  { fullName: "skillsmith/agent-skills", category: "skill-plugin", tagline: "Claude Code에 바로 넣어 쓰는 실무용 스킬 120개 모음", description: "120 practical skills for Claude Code.", total: 31600, lang: "Markdown", rank: { daily: 6, weekly: 4, monthly: 4 }, prevRank: null, streak: 0, skills: 120, gain: { daily: 980, weekly: 4120, monthly: 9800 } },
  { fullName: "browsekit/webhand", category: "browser-agent", tagline: "자연어 한 줄로 브라우저를 클릭하고 입력하는 에이전트", description: "Natural-language browser automation agent.", total: 12400, lang: "Python", rank: { daily: 8, weekly: 1, monthly: 1 }, prevRank: 7, streak: 9, skills: 0, gain: { daily: 860, weekly: 6340, monthly: 21500 } },
  { fullName: "orchestra-ai/crew-lab", category: "multi-agent", tagline: "역할을 나눈 에이전트 여러 개가 함께 일하게 묶는 프레임워크", description: "Role-based multi-agent framework.", total: 8930, lang: "Python", rank: { daily: 11, weekly: 6, monthly: 5 }, prevRank: 11, streak: 3, skills: 0, gain: { daily: 612, weekly: 2980, monthly: 7400 } },
  { fullName: "mcp-hub/postgres-mcp", category: "mcp-server", tagline: "에이전트가 Postgres를 읽기 전용으로 안전하게 조회하는 MCP 서버", description: "Read-only Postgres MCP server.", total: 3210, lang: "Go", rank: { daily: 14, weekly: 12, monthly: 13 }, prevRank: 26, streak: 0, skills: 0, gain: { daily: 455, weekly: 1210, monthly: 2050 } },
  { fullName: "nightowl/deep-scout", category: "research", tagline: null, description: "Autonomous research agent that browses, reads, and writes cited reports.", total: 1870, lang: "TypeScript", rank: { daily: 17, weekly: 10, monthly: 14 }, prevRank: null, streak: 0, skills: 0, gain: { daily: 390, weekly: 1640, monthly: 1860 } },
  { fullName: "quietbuild/review-bot", category: "coding-agent", tagline: "PR이 열릴 때마다 맥락을 읽고 리뷰 코멘트를 남기는 에이전트", description: "Context-aware PR review agent.", total: 6420, lang: "Rust", rank: { daily: 19, weekly: 9, monthly: 7 }, prevRank: 15, streak: 4, skills: 2, gain: { daily: 310, weekly: 1980, monthly: 5300 } },
  { fullName: "promptops/agent-evals", category: "multi-agent", tagline: "에이전트가 실제 작업을 끝까지 해내는지 재는 벤치마크", description: "End-to-end agent task benchmark.", total: 2140, lang: "Python", rank: { daily: 22, weekly: 15, monthly: 12 }, prevRank: 24, streak: 0, skills: 0, gain: { daily: 288, weekly: 960, monthly: 2100 } },
];

const TERMINAL_PILOT_DETAIL = {
  tags: ["cli", "github", "pr-automation", "claude-code"],
  what: "GitHub 이슈 번호만 넘기면 레포를 읽고 수정 계획을 세운 뒤 코드를 고치고 테스트까지 돌려요. 결과는 새 브랜치와 PR로 올라와요. 단계마다 터미널에서 승인하거나 되돌릴 수 있어요.",
  why_trending: "v1.0에서 여러 레포를 한 번에 다루는 기능이 추가되며 개발자 커뮤니티에 널리 공유된 것으로 보여요.",
  install: "npm install -g terminal-pilot\ntp login",
  usage: [
    "레포 폴더에서 `tp init`으로 설정 파일을 만들어요.",
    "`tp run #이슈번호`로 작업을 맡겨요.",
    "제안된 수정 계획을 확인하고 승인해요.",
    "테스트가 통과하면 PR이 자동으로 열려요.",
  ],
  example: "$ tp run #482\n✓ Read issue: redirect fails after login\n✓ Plan: 3 steps\n✓ Edit src/auth/callback.ts\n✓ 42 tests passed\n→ Opened PR #483",
  before_after: {
    scenario: "로그인 버그 이슈가 올라왔고, 오늘 안에 고쳐서 PR까지 올려야 해요.",
    before: "이슈를 읽고 관련 파일을 찾아 원인을 추적해요. 고치고, 테스트를 돌리고, 브랜치를 만들고, PR 설명까지 전부 직접 써요.",
    after: "이슈 번호만 넘기면 원인 파일과 수정 계획을 먼저 보여줘요. 승인하면 테스트를 통과한 PR이 열리고, 나는 리뷰만 하면 돼요.",
    try_prompt: "#482 이슈 고쳐서 PR 올려줘. 수정 계획부터 보여줘.",
  },
};

export function fixtureCards(today: string): TrendingCardRow[] {
  const periods: Period[] = ["daily", "weekly", "monthly"];
  return periods.flatMap((period) =>
    REPOS.map((r): TrendingCardRow => {
      const full = r.fullName === "devloop/terminal-pilot";
      const [, name] = r.fullName.split("/");
      return {
        date: today,
        period,
        source: "github_trending",
        rank: r.rank[period],
        repo_id: r.fullName,
        stars_gained: r.gain[period],
        hot_score: hotScore(r.gain[period], r.total - r.gain[period]),
        prev_rank: period === "daily" ? r.prevRank : r.prevRank === null ? null : r.rank[period],
        streak_days: r.streak,
        full_name: r.fullName,
        description: r.description,
        topics: [],
        language: r.lang,
        homepage: null,
        total_stars: r.total,
        skill_count: r.skills,
        category: r.category,
        tags: full ? TERMINAL_PILOT_DETAIL.tags : ["research", "browser", "citations"],
        tagline: r.tagline,
        what: full ? TERMINAL_PILOT_DETAIL.what : null,
        why_trending: full ? TERMINAL_PILOT_DETAIL.why_trending : null,
        install: full ? TERMINAL_PILOT_DETAIL.install : null,
        usage: full ? TERMINAL_PILOT_DETAIL.usage : null,
        example: full ? TERMINAL_PILOT_DETAIL.example : null,
        before_after: full ? TERMINAL_PILOT_DETAIL.before_after : null,
        claude_code_prompt: full
          ? buildClaudeCodePrompt({
              name: name ?? r.fullName,
              repoUrl: `https://github.com/${r.fullName}`,
              install: TERMINAL_PILOT_DETAIL.install,
              tryPrompt: TERMINAL_PILOT_DETAIL.before_after.try_prompt,
            })
          : null,
        generated_at: r.tagline ? `${today}T00:30:00Z` : null,
      };
    }),
  );
}

function hotScore(delta: number, base: number): number {
  return delta * Math.log10(1 + (delta / (base + 100)) * 100);
}

export function fixtureSnapshots(repoId: string, today: string): StarSnapshotRow[] {
  const repo = REPOS.find((r) => r.fullName === repoId);
  if (!repo || repo.tagline === null) return []; // pending repo: not enough history yet
  const out: StarSnapshotRow[] = [];
  const start = repo.total * 0.59;
  for (let i = 0; i < 30; i++) {
    const v = start + (repo.total * 0.0045) * i + Math.pow(Math.max(0, i - 22), 2) * (repo.total * 0.0057);
    out.push({ date: addDays(today, i - 29), stars: Math.round(Math.min(v, repo.total)) });
  }
  out[out.length - 1] = { date: today, stars: repo.total };
  return out;
}

export function fixtureSkills(repoId: string): SkillRow[] {
  if (repoId !== "devloop/terminal-pilot") return [];
  return [
    { id: `${repoId}:skills/pr-writer/SKILL.md`, path: "skills/pr-writer/SKILL.md", kind: "skill", name: "pr-writer", description: "변경 내용을 읽고 PR 설명을 써요" },
    { id: `${repoId}:agents/test-fixer.md`, path: "agents/test-fixer.md", kind: "subagent", name: "test-fixer", description: "실패한 테스트의 원인을 찾아 고쳐요" },
    { id: `${repoId}:mcp/repo-map`, path: "mcp/repo-map", kind: "mcp", name: "repo-map", description: "레포 구조를 에이전트에게 알려줘요" },
    { id: `${repoId}:plugins/release-notes`, path: "plugins/release-notes", kind: "plugin", name: "release-notes", description: "커밋 기록으로 릴리스 노트를 만들어요" },
  ];
}

export function fixtureBestDailyRank(repoId: string, today: string): { rank: number; date: string } | null {
  const repo = REPOS.find((r) => r.fullName === repoId);
  if (!repo) return null;
  return repo.fullName === "devloop/terminal-pilot"
    ? { rank: 1, date: addDays(today, -2) }
    : { rank: repo.rank.daily, date: today };
}
