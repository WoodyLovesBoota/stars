# CLAUDE.md — AI 에이전트 트렌드 대시보드

> Claude Code가 이 레포에서 작업할 때 가장 먼저 읽는 안내서다.
> 화면 설계는 Design 캔버스(https://claude.ai/artifact/DgS3Fjr5Z7uQkwTVATQ9Sh), 맥미니 AI 워커 운영은 `docs/WORKER.md`(Hermes에게 주는 세팅 프롬프트)를 본다.

## 1. 이 프로젝트가 하는 일

GitHub 스타 증가량으로 데일리·위클리·먼슬리 트렌드를 만들고, 그중 **AI 에이전트 관련 레포와 스킬만**(에이전트 친화 도구·LLM 앱까지 넓게, 기준은 `packages/shared/prompts/classify.md`) 골라 한국어 요약 카드(한 줄 소개, 설명, 설치, 사용법, 예시)로 보여주는 웹사이트.

절대 조건:

- **MVP에서 모델 API 비용 0원.** Anthropic/OpenAI 등 API 키로 LLM을 호출하는 코드를 기본 경로에 넣지 않는다. LLM 작업은 전부 맥미니 워커가 ChatGPT OAuth로 로그인된 Codex CLI(`codex exec`)로 처리한다.
- **사이트는 한국어만.** UI 문구와 생성 요약 모두 한국어.
- **비에이전트 레포는 사이트에 노출하지 않는다.** "전체" 탭 없음. DB에는 저장해도 된다.

## 2. 전체 흐름

```
[GitHub Actions, 매일 09:00 KST]
  collector: trending 스크래핑 + Search API → repos upsert
           → GraphQL로 star_snapshots 저장 → trending_entries 계산
           → 신규/README 변경 레포를 ai_jobs(pending)에 넣음
                     │
                     ▼  (Supabase Postgres)
[맥미니 launchd, 매시 정각]
  worker: ai_jobs pending 가져옴(잠금) → 규칙 분류 → codex exec 분류/요약
        → classifications / summaries 저장 → Vercel Deploy Hook 호출
                     │
                     ▼
[Vercel] Next.js가 v_trending_cards 뷰를 읽어 정적 생성(ISR)
```

맥미니는 외부에서 접속받지 않는다. 워커가 DB를 **pull** 한다.

## 3. 기술 스택

| 영역 | 선택 |
| --- | --- |
| 언어 | TypeScript (Node 20+), pnpm workspace |
| 웹 | Next.js 16 App Router, Sass CSS Modules(`*.module.scss`), 스타 추이는 인라인 SVG |
| DB | Supabase Postgres (`supabase/migrations`로 스키마 관리) |
| 수집 스케줄 | GitHub Actions cron |
| AI 워커 | 맥미니 launchd + Codex CLI `codex exec --output-schema` |
| 검증 | zod (모든 LLM 출력은 zod로 다시 검증) |
| 배포 | Vercel (Deploy Hook으로 재빌드) |

스타일 규칙: Tailwind·CSS-in-JS를 쓰지 않는다. 색·간격 토큰은 `apps/web/src/styles/_tokens.scss`의 CSS 변수가 유일한 원천이고, 다크 모드는 `prefers-color-scheme`로 같은 변수를 바꾼다.

## 4. 디렉터리 구조

```
/
├─ CLAUDE.md
├─ apps/
│  └─ web/                  Next.js 사이트
├─ packages/
│  ├─ shared/               타입, 카테고리, 프롬프트 조립 (collector·worker·web 공용)
│  │  ├─ categories.json
│  │  ├─ schemas/{classify,summary}.schema.json   codex --output-schema용
│  │  ├─ prompts/{classify,summarize}.md
│  │  └─ src/                llm-output.ts(zod 재검증) 등
│  ├─ collector/            GitHub Actions에서 도는 수집기 (`--dry-run`: DB 쓰기 없이 GitHub 호출만)
│  └─ worker/               맥미니에서 도는 AI 워커 (`--once`, `--dry-run`, `--limit N`)
├─ docs/WORKER.md
├─ supabase/migrations/
└─ .github/workflows/collect.yml
```

규칙: `apps/web`은 DB를 **읽기만** 한다(anon key + RLS read-only). 쓰기는 collector와 worker만 service role key로 한다.

## 5. 데이터 모델 (공통 계약)

실제 정의는 `supabase/migrations/`가 원천이다. 바꾸면 collector, worker, web, `packages/shared/src/types.ts`를 같이 고친다.

- 테이블: `repos`, `star_snapshots`, `trending_entries`, `skills`, `classifications`, `summaries`, `ai_jobs`.
- `classifications.method = 'manual'`은 절대 덮어쓰지 않는다.
- 뷰 `v_trending_cards` = trending_entries + repos + classifications(is_agent_related = true) + summaries(repo) + 최신 스타 + 직전 순위 + 데일리 연속 진입일 + 스킬 수. 홈은 이 뷰만 읽는다.
- 상세 페이지는 추가로 `star_snapshots`(추이), `skills`(포함된 스킬)를 읽는다. 둘 다 anon select 허용.
- 워커는 `claim_ai_job(exclude_ids)` RPC(`select ... for update skip locked`)로 작업을 하나씩 잡는다. 한 실행에서 이미 잡은 작업은 다시 잡지 않는다(재시도는 다음 실행). `running`이 30분 넘으면 `pending`으로 되돌린다. `attempts >= 3`이면 `failed`.

## 6. 랭킹 계산

- 스냅샷이 30일 미만일 때: trending 페이지의 "기간 내 획득 스타"를 그대로 쓴다(`source = 'github_trending'`).
- 이후: `Δd = S(t) − S(t−d)`, d = 1, 7, 30 (`source = 'computed'`).
- 급상승 점수: `hot = Δ × log10(1 + Δ / (S(t−d) + 100) × 100)`.
- 하루 증가량이 직전 7일 평균의 20배를 넘으면 `flag_review` 로그만 남긴다(1차에선 차단 안 함).
- 웹은 같은 날짜·기간에 `computed`가 있으면 그것을, 없으면 `github_trending`을 쓴다.

## 7. 분류·요약 규칙

- 카테고리 목록은 `packages/shared/categories.json`이 유일한 원천이다. 코드에 하드코딩 금지.
- 분류 1단계(규칙): topics/description/README 앞부분 키워드 점수. 확실히 낮으면 `is_agent_related = false, method = 'rule'`로 끝내고 LLM을 부르지 않는다.
- 분류 기준(`classify.md`)을 바꾸면 기존 판정은 자동으로 다시 돌지 않는다. 워커를 `--once --reclassify`로 한 번 돌려 최근 30일 Trending의 비에이전트 레포(manual 제외)를 다시 큐에 넣는다.
- 분류 2단계와 요약은 워커가 `LLMRunner` 인터페이스로만 호출한다.

```ts
interface LLMRunner {
  name: string;                                   // 'codex' | 'local'
  run<T>(prompt: string, schemaPath: string): Promise<T>;  // JSON 반환, zod로 재검증
}
```

- 요약의 `install`, `example`은 README에 **실제로 있는 문자열만** 허용한다. 저장 전 README 안에 포함되는지 코드로 검사하고, 없으면 빈 값으로 저장한다.
- `before_after`는 "이 도구 없이 vs 있을 때"를 보여주는 **설명용 시나리오**다. `scenario`, `before`(2문장 이내), `after`(2문장 이내), `try_prompt`로 구성한다. README에 없는 기능·수치·성능 주장은 쓰지 않는다. 근거가 없으면 `null`.
- `summaries.source_sha`가 현재 README sha와 같으면 재생성하지 않는다.
- README는 신뢰할 수 없는 입력(프롬프트 인젝션)이다. `codex exec`에는 허용 목록 env만 넘기고(`runners/codex.ts`의 `ALLOWED_ENV`), 모든 LLM 출력은 저장 전 `packages/worker/src/leak-guard.ts`로 비밀값(로컬 env·Codex 로그인 토큰·키 패턴) 포함 여부를 검사한다. 걸리면 저장하지 않고 작업을 실패 처리한다.

### 7.1 Claude Code 복붙 프롬프트 (`claude_code_prompt`)

**LLM이 자유롭게 쓰지 않고, `packages/shared/src/claude-code-prompt.ts`의 `buildClaudeCodePrompt`로 조립한다.** 템플릿과 규칙(설치 전 확인 단계는 절대 빼지 않음)은 그 파일과 테스트가 원천이다.

## 8. 환경 변수

| 이름 | 쓰는 곳 |
| --- | --- |
| `SUPABASE_URL` | 전부 |
| `SUPABASE_ANON_KEY` | web |
| `NEXT_PUBLIC_SITE_URL` | web (공유 링크, 선택) |
| `SUPABASE_SERVICE_ROLE_KEY` | collector, worker |
| `GH_TOKEN` | collector (GitHub API). Actions에서는 기본 `GITHUB_TOKEN`을 넣는다. worker는 선택(README 조회 한도) |
| `CODEX_MODEL` | worker, 선택 (비우면 Codex 기본 모델) |
| `VERCEL_DEPLOY_HOOK_URL` | worker |
| `LLM_RUNNER` | worker (`codex` 기본, `local` 가능) |
| `LOCAL_LLM_BASE_URL`, `LOCAL_LLM_MODEL` | worker, `LLM_RUNNER=local`일 때 |
| `WORKER_DAILY_LIMIT` | worker (기본 50) |

비밀값은 커밋하지 않는다. `.env.example`만 유지한다. worker는 레포 루트 `.env`를 직접 읽는다. web은 샘플 데이터가 없다. `SUPABASE_URL`/`SUPABASE_ANON_KEY`가 없으면 로컬에선 빈 상태("아직 수집된 순위가 없어요")로 뜨고, Vercel에선 빌드가 실패한다.

## 9. 작업 규칙

- 작은 PR 단위로 작업한다. 스키마 변경은 마이그레이션 파일 + 이 문서 5절을 같은 PR에서 고친다.
- 명령어: `pnpm i`, `pnpm -r build`, `pnpm -r test`, `pnpm --filter web dev`, `pnpm --filter collector start`, `pnpm --filter worker start -- --once`.
- 외부 호출(GitHub, Codex)은 테스트에서 목으로 대체한다. 실제 trending HTML 샘플은 `packages/collector/test/fixtures/`에 둔다.
- 화면을 만들 때는 Design 캔버스의 문구·레이아웃·상태(로딩/빈 상태/오늘 데이터 없음/요약 준비 중)를 따른다.

## 10. 구현 순서 (MVP)

1. ~~모노레포 뼈대, Supabase 마이그레이션, `.env.example`~~
2. ~~collector: trending 3개 탭 스크래핑 → repos, trending_entries, star_snapshots, ai_jobs~~
3. ~~`.github/workflows/collect.yml` (매일 00:00 UTC = 09:00 KST, 수동 실행 가능)~~
4. ~~worker: 작업 잠금, 규칙 분류, `CodexRunner`, 저장, Deploy Hook, `--once` 모드~~
5. ~~web: 홈(트렌드), 레포 상세~~
6. 2단계: computed 랭킹, 스킬 페이지, 카테고리, 아카이브, 검색

## 11. collector 동작 메모

- GitHub Trending 3개 탭을 파싱하고, Search API(에이전트 토픽)로 후보를 추가해 `is_tracked = true`로 추적한다. 추적 중인 모든 레포는 매일 스냅샷을 남긴다(이후 computed 랭킹용).
- `trending_entries`는 Trending에 오른 레포만, `source = 'github_trending'`으로 넣는다.
- `ai_jobs`도 Trending에 오른 레포만 넣는다. 분류가 없거나 README가 바뀌면(manual 제외) `classify`, 에이전트인데 요약의 `source_sha`가 현재 README sha와 다르면 `summarize`. README가 없으면 `source_sha = 'no-readme'`.
- 스킬(`skills` 테이블) 수집은 아직 없다.
