import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buildClaudeCodePrompt, categoryLabel } from "@stars/shared";
import { ClaudeCodeBox } from "@/components/ClaudeCodeBox";
import { CodeBlock } from "@/components/CodeBlock";
import { CopyButton } from "@/components/CopyButton";
import { DetailHeader } from "@/components/DetailHeader";
import { Book, External } from "@/components/Icons";
import { InlineCode } from "@/components/InlineCode";
import { StarChart } from "@/components/StarChart";
import { getRepoDetail, getStaticRepoNames } from "@/lib/data";
import { formatCount, formatGain, formatKoreanDate, githubUrl, todayKst } from "@/lib/format";
import styles from "./page.module.scss";

export const revalidate = 3600;

interface Params {
  owner: string;
  name: string;
}

export async function generateStaticParams(): Promise<Params[]> {
  const names = await getStaticRepoNames();
  return names.map((n) => {
    const [owner = "", name = ""] = n.split("/");
    return { owner, name };
  });
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { owner, name } = await params;
  const detail = await getRepoDetail(`${owner}/${name}`);
  if (!detail) return { title: "찾을 수 없는 레포" };
  return {
    title: `${owner}/${name}`,
    description: detail.card.tagline ?? detail.card.description ?? undefined,
  };
}

const SKILL_KIND_LABEL: Record<string, string> = { skill: "skill", plugin: "plugin", mcp: "MCP", subagent: "subagent" };

export default async function RepoPage({ params }: { params: Promise<Params> }) {
  const { owner, name } = await params;
  const fullName = `${owner}/${name}`;
  const detail = await getRepoDetail(fullName);
  if (!detail) notFound();

  const { card, snapshots, skills, best } = detail;
  const repoUrl = githubUrl(card.full_name);
  const readmeUrl = `${repoUrl}#readme`;
  const catLabel = categoryLabel(card.category);
  const full = card.tagline !== null;
  const ba = card.before_after;
  const ccPrompt =
    card.claude_code_prompt ??
    buildClaudeCodePrompt({ name, repoUrl, install: card.install, tryPrompt: ba?.try_prompt });

  return (
    <>
      <DetailHeader shareTitle={fullName} />
      <main className={styles.main}>
        <section className={styles.hero}>
          <h1 className={styles.h1}>
            <span className={styles.owner}>{owner}/</span>
            {name}
          </h1>
          <div className={styles.tags}>
            {catLabel && <Link href={`/categories?c=${card.category}`} className={styles.catPill}>{catLabel}</Link>}
            {(card.tags ?? []).map((t) => (
              <span key={t} className={styles.tag}>#{t}</span>
            ))}
          </div>
          <a href={repoUrl} target="_blank" rel="noopener noreferrer" className={styles.ghBtn}>
            GitHub에서 보기
            <External size={16} />
          </a>
        </section>

        <dl className={styles.stats}>
          <div>
            <dt>총 스타</dt>
            <dd>{card.total_stars == null ? "—" : formatCount(card.total_stars)}</dd>
          </div>
          <div>
            <dt>오늘</dt>
            <dd className={styles.accent}>{formatGain(detail.todayGain)}</dd>
          </div>
          <div>
            <dt>이번 주</dt>
            <dd className={styles.accent}>{formatGain(detail.weekGain)}</dd>
          </div>
          <div>
            <dt>최고 순위</dt>
            <dd>
              {best ? `데일리 ${best.rank}위` : "—"}
              {best && <span className={styles.statSub}>{formatKoreanDate(best.date)}</span>}
            </dd>
          </div>
        </dl>

        <div className={styles.content}>
          {full ? (
            <>
              <section className={styles.taglineSec}>
                <p className={styles.tagline}>{card.tagline}</p>
                <p className={styles.aiNote}>AI가 README를 바탕으로 요약했어요.</p>
              </section>

              {card.what && (
                <section className={styles.sec}>
                  <h2 className={styles.h2}>무엇인가요?</h2>
                  <p className={styles.body}>{card.what}</p>
                </section>
              )}

              {card.why_trending && (
                <section className={styles.sec}>
                  <h2 className={styles.h2}>왜 뜨고 있나요?</h2>
                  <p className={styles.body}>
                    <span className={styles.guess}>추정</span>
                    {card.why_trending}
                  </p>
                </section>
              )}

              <section className={styles.secWide}>
                {ba && (
                  <>
                    <h2 className={styles.h2Lg}>써보면 이렇게 달라져요</h2>
                    <p className={styles.scenario}>{ba.scenario}</p>
                    <div className={styles.compare}>
                      <div className={styles.before}>
                        <span className={styles.compareLabel}>없이</span>
                        <p>{ba.before}</p>
                      </div>
                      <div className={styles.after}>
                        <span className={styles.compareLabel}>쓰면</span>
                        <p>{ba.after}</p>
                      </div>
                    </div>
                    {ba.try_prompt && (
                      <div className={styles.tryBox}>
                        <span className={styles.compareLabel}>이렇게 말해보세요</span>
                        <p className={styles.tryText}>“{ba.try_prompt}”</p>
                        <CopyButton text={ba.try_prompt} className={styles.tryCopy} />
                      </div>
                    )}
                    <p className={styles.exampleNote}>설명을 위한 예시 상황이에요.</p>
                  </>
                )}
                <ClaudeCodeBox prompt={ccPrompt} />
              </section>

              {card.install && (
                <section className={styles.secWide}>
                  <h2 className={styles.h2}>설치</h2>
                  <CodeBlock code={card.install} />
                </section>
              )}

              {card.usage && card.usage.length > 0 && (
                <section className={styles.sec}>
                  <h2 className={styles.h2}>사용법</h2>
                  <ol className={styles.steps}>
                    {card.usage.map((u, i) => (
                      <li key={i}>
                        <span className={styles.stepNum}>{i + 1}</span>
                        <span>
                          <InlineCode text={u} codeClassName={styles.code} />
                        </span>
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {card.example && (
                <section className={styles.sec}>
                  <h2 className={styles.h2}>README 예시</h2>
                  <CodeBlock code={card.example} variant="example" />
                </section>
              )}
            </>
          ) : (
            <>
              <section className={styles.pendingHead}>
                <span className={styles.pendingBadge}>요약 준비 중</span>
                {card.description && <p className={styles.pendingDesc}>{card.description}</p>}
              </section>
              <section className={styles.pendingBox}>
                <p>한국어 요약을 준비하고 있어요. 그동안 원문 README에서 설치 방법과 사용법을 확인해 보세요.</p>
                <a href={readmeUrl} target="_blank" rel="noopener noreferrer" className={styles.readmeBtn}>
                  <Book size={16} />
                  README에서 설치 방법 보기
                </a>
              </section>
            </>
          )}
        </div>

        <section className={`${styles.sec} ${styles.chartSec}`}>
          <div className={styles.secHead}>
            <h2 className={styles.h2}>스타 추이</h2>
            <span className={styles.secMeta}>최근 30일</span>
          </div>
          <StarChart snapshots={snapshots} />
        </section>

        {full && skills.length > 0 && (
          <section className={`${styles.sec} ${styles.skillsSec}`}>
            <div className={styles.secHead}>
              <h2 className={styles.h2}>포함된 스킬</h2>
              <span className={styles.secMeta}>{skills.length}개</span>
            </div>
            <ul className={styles.skills}>
              {skills.map((s) => (
                <li key={s.id}>
                  <a href={`${repoUrl}/blob/HEAD/${s.path}`} target="_blank" rel="noopener noreferrer" className={styles.skill}>
                    {s.kind && <span className={styles.skillKind}>{SKILL_KIND_LABEL[s.kind] ?? s.kind}</span>}
                    <span className={styles.skillName}>{s.name ?? s.path}</span>
                    {s.description && <span className={styles.skillDesc}>{s.description}</span>}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer className={styles.footer}>
          {full && card.generated_at && <>AI가 README를 바탕으로 요약했어요. 마지막 생성: {formatKoreanDate(todayKst(new Date(card.generated_at)))} · </>}
          <a href={readmeUrl} target="_blank" rel="noopener noreferrer">원문 README</a>
        </footer>
      </main>
    </>
  );
}
