# stars — AI 에이전트 트렌드 대시보드

GitHub 스타 증가량으로 데일리·위클리·먼슬리 트렌드를 만들고, 그중 **AI 에이전트 관련 레포만** 골라 한국어 요약 카드로 보여주는 웹사이트입니다.

각 카드에는 한 줄 소개, 설명, 설치 방법, 사용법, 예시, 그리고 Claude Code에 바로 붙여 넣을 수 있는 프롬프트가 들어갑니다.

- 사이트는 한국어만 지원합니다.
- 에이전트와 관련 없는 레포는 노출하지 않습니다. 분류 기준은 [`packages/shared/prompts/classify.md`](packages/shared/prompts/classify.md)에 있습니다.
- 모델 API 비용 0원으로 운영합니다. LLM 작업은 ChatGPT 계정으로 로그인한 Codex CLI(`codex exec`)가 맥미니에서 처리하고, API 키로 LLM을 호출하지 않습니다.

## 동작 방식

```
[GitHub Actions, 매일 09:00 KST]
  collector: GitHub Trending 스크래핑 + Search API → 레포·스타 스냅샷·순위 저장
           → 새 레포나 README가 바뀐 레포를 ai_jobs 큐에 추가
                     │
                     ▼  Supabase Postgres
[맥미니 launchd, 매시 정각]
  worker: 큐에서 작업을 잡아 규칙 분류 → codex exec로 분류·요약
        → 결과 저장 → Vercel Deploy Hook 호출
                     │
                     ▼
[Vercel] Next.js가 DB를 읽어 정적 생성(ISR)
```

맥미니는 외부 접속을 받지 않고, 워커가 DB에서 작업을 가져갑니다(pull).

## 기술 스택

| 영역 | 사용 기술 |
| --- | --- |
| 언어 | TypeScript (Node 20+), pnpm workspace |
| 웹 | Next.js 16 App Router, Sass CSS Modules, 인라인 SVG 차트 |
| DB | Supabase Postgres (RLS, `supabase/migrations`) |
| 수집 | GitHub Actions cron |
| AI 워커 | macOS launchd + Codex CLI `codex exec --output-schema` |
| 검증 | zod (모든 LLM 출력을 다시 검증) |
| 배포 | Vercel |

## 디렉터리 구조

```
apps/web/            Next.js 사이트 (DB 읽기 전용)
packages/shared/     공용 타입, 카테고리, 프롬프트, 출력 스키마
packages/collector/  GitHub Actions에서 도는 수집기
packages/worker/     맥미니에서 도는 AI 워커
supabase/migrations/ DB 스키마
docs/WORKER.md       맥미니 워커 세팅 가이드
```

## 로컬에서 실행하기

필요한 것: Node 20 이상, pnpm(`corepack enable`), Supabase 프로젝트.

```bash
pnpm i
cp .env.example .env     # collector·worker용 (레포 루트)
# 웹은 apps/web/.env.local 에 SUPABASE_URL, SUPABASE_ANON_KEY 를 넣습니다
```

DB 스키마는 `supabase/migrations/`의 SQL을 순서대로 적용합니다.

| 명령 | 하는 일 |
| --- | --- |
| `pnpm --filter web dev` | 웹 개발 서버 |
| `pnpm --filter collector start -- --dry-run` | DB에 쓰지 않고 수집만 실행 |
| `pnpm --filter worker start -- --once --dry-run` | DB에 쓰지 않고 워커 한 번 실행 |
| `pnpm -r test` | 전체 테스트 |
| `pnpm -r build` | 전체 빌드·타입 검사 |

Supabase 키가 없으면 웹은 로컬에서 빈 상태("아직 수집된 순위가 없어요")로 뜹니다.

환경 변수 목록과 용도는 [`.env.example`](.env.example)과 [`CLAUDE.md`](CLAUDE.md) 8절을 참고하세요. 워커 운영(launchd, Codex 로그인)은 [`docs/WORKER.md`](docs/WORKER.md)에 정리돼 있습니다.

## 랭킹 계산

- 스냅샷이 30일 미만이면 GitHub Trending 페이지의 "기간 내 획득 스타"를 그대로 씁니다.
- 30일 이후에는 `Δd = S(t) − S(t−d)`(d = 1, 7, 30)로 직접 계산합니다.
- 급상승 점수: `hot = Δ × log10(1 + Δ / (S(t−d) + 100) × 100)`

## 요약의 신뢰성과 보안

- 설치 명령과 예시는 README에 **실제로 있는 문자열만** 저장합니다. 저장하기 전에 코드로 확인합니다.
- README는 신뢰할 수 없는 입력으로 취급합니다. 그래서 두 가지를 막습니다.
  - Codex 프로세스에는 허용 목록에 있는 환경 변수만 넘깁니다.
  - 모든 LLM 출력은 저장하기 전에 비밀값이 섞였는지 검사합니다([`leak-guard.ts`](packages/worker/src/leak-guard.ts)).
- 웹은 anon key와 RLS로 읽기만 합니다. 쓰기는 collector와 worker만 service role key로 합니다.

보안 문제를 발견하면 공개 이슈 대신 GitHub의 Private vulnerability reporting으로 알려주세요.
