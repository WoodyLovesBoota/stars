# 맥미니 AI 워커 세팅 — Hermes용 프롬프트

> 이 문서 전체를 맥미니의 Hermes에게 그대로 전달한다.
> 워커 코드는 레포의 `packages/worker`에 있다. Hermes의 일은 **설치·환경 변수·스케줄 등록·점검**이다. 코드는 고치지 않는다.

---

## 너에게 맡기는 일

이 맥미니에서 "AI 에이전트 트렌드 대시보드"의 **AI 워커**가 매시 정각에 자동으로 돌도록 세팅해줘.

워커가 하는 일:

1. Supabase Postgres의 `ai_jobs` 테이블에서 `pending` 작업을 하나씩 잡는다(`claim_ai_job` 함수).
2. 각 GitHub 레포의 README를 받아, 키워드 규칙으로 확실한 비에이전트는 LLM 없이 끝내고, 나머지는 Codex CLI(`codex exec`)로 **분류**와 **한국어 요약**을 JSON으로 만든다.
3. 결과를 `classifications` / `summaries` 테이블에 저장한다.
4. 사이트에 보일 결과를 하나라도 저장했으면 Vercel Deploy Hook을 호출한다.

## 지켜야 할 규칙

- **유료 모델 API 키를 쓰지 않는다.** OpenAI/Anthropic API 키를 만들거나 설정하지 마. Codex는 ChatGPT 계정 로그인으로만 쓴다. 워커는 `OPENAI_API_KEY`, `CODEX_API_KEY` 등을 자식 프로세스 환경에서 지우지만, `.env`와 plist에도 넣지 마.
- 비밀값(Supabase service role key, Deploy Hook URL)은 `~/agent-trends/.env`에만 두고 권한을 `600`으로. 로그나 채팅에 값을 출력하지 마.
- 이 작업과 관계없는 시스템 설정, 다른 launchd 작업, 다른 Codex/Hermes 설정은 건드리지 마.
- 로그인처럼 사람이 브라우저에서 눌러야 하는 단계, 비밀값 입력은 멈추고 나(woody)에게 알려줘.
- 레포 코드는 수정하지 마. 문제가 있으면 증상과 로그를 보고해줘.
- 각 단계가 끝나면 무엇을 했고 결과가 어땠는지 짧게 보고해줘.

## 0단계: woody가 먼저 할 일 (Hermes는 확인만)

- Supabase SQL Editor에서 `supabase/migrations/20261110010000_worker_claim.sql`이 적용돼 있어야 한다. 안 돼 있으면 4단계 실제 실행에서 `claim_ai_job` 함수가 없다는 오류가 난다. 그때는 멈추고 알려줘.

## 1단계: 사전 점검

다음을 확인하고 결과를 표로 보고해:

| 항목 | 확인 방법 | 기대값 |
| --- | --- | --- |
| macOS / 칩 | `sw_vers`, `uname -m` | arm64 |
| Node | `node -v` | v20.12 이상 |
| pnpm | `pnpm -v` (레포 안에서) | 8.15 이상. 레포의 `packageManager`를 corepack이 따른다 |
| git | `git --version` | 있음 |
| Codex CLI | `codex --version`, `which codex` | 있음 (경로도 기록) |
| Codex 로그인 | `codex login status` | ChatGPT 계정으로 로그인됨 |
| 절전 설정 | `pmset -g` | `sleep 0` 또는 전원 연결 시 잠자기 안 함 |

없는 것은 설치:

- Node: `brew install node` (Homebrew 없으면 먼저 알려줘)
- pnpm: `corepack enable`
- Codex CLI: `npm i -g @openai/codex`

## 2단계: Codex 동작 확인

- Hermes에 `openai-codex` 제공자가 연결돼 있어도, 워커는 Codex CLI 자체 로그인(`~/.codex/auth.json`)을 쓴다. 둘은 따로다.
- 로그인이 안 돼 있으면 `codex login`을 실행하고 **ChatGPT로 로그인**하게 나에게 안내해줘. API 키 로그인은 고르지 않는다.
- 확인 테스트:

```bash
mkdir -p /tmp/agent-trends
echo '{"type":"object","properties":{"ok":{"type":"boolean"}},"required":["ok"],"additionalProperties":false}' > /tmp/agent-trends/ok.schema.json
codex exec --skip-git-repo-check --ephemeral --sandbox read-only \
  --output-schema /tmp/agent-trends/ok.schema.json -o /tmp/agent-trends/ok.json \
  "JSON으로 ok: true 만 답해"
cat /tmp/agent-trends/ok.json
```

`{"ok":true}`가 나오면 통과.

## 3단계: 레포 받기와 환경 변수

레포는 private이다. clone 인증이 안 되면 멈추고 알려줘(woody가 `gh auth login` 또는 deploy key를 준비한다).

```bash
git clone https://github.com/WoodyLovesBoota/stars.git ~/agent-trends
cd ~/agent-trends
pnpm i
pnpm --filter worker build      # 타입 검사
pnpm --filter worker test       # 외부 호출 없는 단위 테스트
touch .env && chmod 600 .env
mkdir -p logs
```

`~/agent-trends/.env`에 채울 값 (값은 나에게 물어봐, 레포 루트의 `.env`를 워커가 직접 읽는다):

```
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
VERCEL_DEPLOY_HOOK_URL=        # 아직 없으면 비워둔다. 비어 있으면 호출을 건너뛴다
LLM_RUNNER=codex
WORKER_DAILY_LIMIT=50
# 선택
GH_TOKEN=                      # README 조회 한도(비로그인 시간당 60회)를 늘리고 싶을 때. 읽기 전용 토큰
CODEX_MODEL=                   # 비우면 Codex 기본 모델
# LLM_RUNNER=local 일 때만
LOCAL_LLM_BASE_URL=
LOCAL_LLM_MODEL=
```

## 4단계: 한 번 수동 실행

```bash
cd ~/agent-trends && pnpm --filter worker start -- --once --dry-run
```

- `--dry-run`: `pending` 작업을 잡지 않고 들여다보기만 한다. Codex는 실제로 호출하고, 결과는 출력만 하고 DB에는 쓰지 않는다. 분류가 에이전트로 나오면 이어서 요약까지 출력한다. 기본 4건, `--limit N`으로 조절.
- 출력된 분류·요약 1~2개를 나에게 보여줘.
- 내가 괜찮다고 하면 `--dry-run` 없이 한 번 더 실행해서 DB 저장과 Deploy Hook 호출까지 확인해. 마지막 줄의 JSON(`processed`, `done`, `failed`, `stoppedBy`)을 보고해줘.

## 5단계: launchd 등록 (매시 정각)

실행할 때마다 `git pull`로 최신 코드를 받는다(pull이 실패해도 워커는 기존 코드로 돈다). 그래서 레포를 push하면 다음 정각부터 맥미니에 반영된다.

launchd는 `.zshrc`를 읽지 않는다. 그래서 `codex`, `node`, `pnpm`이 있는 디렉터리를 plist에 `PATH`로 직접 넣는다.

1. 경로 확인: `dirname "$(which codex)"`, `dirname "$(which node)"`, `dirname "$(which pnpm)"`
2. `~/Library/LaunchAgents/com.woody.agent-trends.worker.plist` 를 만든다. `USERNAME`과 `PATH` 값은 실제 값으로 바꾼다.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.woody.agent-trends.worker</string>
  <key>WorkingDirectory</key><string>/Users/USERNAME/agent-trends</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/zsh</string><string>-lc</string>
    <string>git pull --ff-only -q &amp;&amp; pnpm i --frozen-lockfile --silent; pnpm --filter worker start -- --once</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:CODEX_AND_NODE_DIRS</string>
  </dict>
  <key>StartCalendarInterval</key>
  <dict><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>/Users/USERNAME/agent-trends/logs/worker.log</string>
  <key>StandardErrorPath</key><string>/Users/USERNAME/agent-trends/logs/worker.err.log</string>
</dict>
</plist>
```

3. 문법 검사: `plutil -lint ~/Library/LaunchAgents/com.woody.agent-trends.worker.plist`
4. 등록: `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.woody.agent-trends.worker.plist`
5. 바로 시험: `launchctl kickstart -k gui/$(id -u)/com.woody.agent-trends.worker` 후 `tail -n 30 ~/agent-trends/logs/worker.log ~/agent-trends/logs/worker.err.log`
6. `command not found`가 나오면 plist의 `PATH`를 고치고 `launchctl bootout gui/$(id -u)/com.woody.agent-trends.worker` 후 다시 bootstrap 한다.

## 6단계: 운영 점검 기준

매일 한 번(예: 오전 10시) 아래를 확인해서 문제 있을 때만 알려줘:

- 최근 24시간 `worker.err.log`나 `worker.log`에 `failed`가 반복되는지
- 로그 마지막 JSON의 `stoppedBy`가 `usage-limit`인지 → `WORKER_DAILY_LIMIT`을 절반으로 줄이자고 제안
- `codex login status`가 로그아웃 상태인지 → 재로그인 안내
- 레포 업데이트가 필요하다고 내가 말하면: `cd ~/agent-trends && git pull && pnpm i`
- 분류 기준이 바뀌었다고 내가 말하면: 위 업데이트 후 `cd ~/agent-trends && pnpm --filter worker start -- --once --reclassify --dry-run`으로 다시 큐에 들어갈 개수를 보여주고, 내 확인을 받은 뒤 `--dry-run` 없이 한 번 실행한다. 하루 한도(`WORKER_DAILY_LIMIT`)에 걸린 나머지는 매시 실행이 이어서 처리한다.

## 참고: 워커 내부 동작 (코드는 레포에 있음)

- 작업 잡기: `claim_ai_job()`가 `for update skip locked`로 하나씩 잡는다. `running`이 30분 넘으면 `pending`으로 되돌린다. 실패하면 다음 실행에서 다시 시도하고, 3회 실패하면 `failed`.
- 한 번 실행에 최대 30건, 하루 LLM 호출은 `WORKER_DAILY_LIMIT`(기본 50)까지. Codex가 사용량 한도를 알리면 그 작업을 `pending`으로 되돌리고 실행을 멈춘다.
- 분류: `packages/shared/prompts/classify.md` + `schemas/classify.schema.json`. 사람이 직접 정한(`manual`) 분류는 덮어쓰지 않는다.
- 요약: `prompts/summarize.md` + `schemas/summary.schema.json`. 설치 명령·예시는 README에 실제 있는 문자열만 남긴다.
- Codex 호출 형태 (프롬프트는 stdin, 작업 폴더는 `/tmp/agent-trends`):

```bash
codex exec --skip-git-repo-check --ephemeral --sandbox read-only --color never \
  -C /tmp/agent-trends --output-schema <schema.json> -o <out.json> -
```

## 대안: 로컬 모델로 돌리기

Codex 한도가 부족하거나 로그인이 막히면 `.env`에서 `LLM_RUNNER=local`로 바꾼다. 맥미니의 로컬 모델 서버(Ollama, LM Studio 등)가 OpenAI 호환 `/v1/chat/completions`와 JSON schema 응답 형식을 지원해야 한다.

- `LOCAL_LLM_BASE_URL` 예: `http://127.0.0.1:11434/v1`
- `LOCAL_LLM_MODEL`: 실제 모델 이름
- 바꾼 뒤 `--dry-run` 결과를 나에게 먼저 보여줘.
