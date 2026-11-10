import { SiteHeader } from "@/components/SiteHeader";
import styles from "./page.module.scss";

export const metadata = { title: "소개" };

export default function AboutPage() {
  return (
    <>
      <SiteHeader />
      <main className={styles.main}>
        <h1 className={styles.title}>소개</h1>

        <section className={styles.section}>
          <h2>무엇을 보여주나요?</h2>
          <p>GitHub에서 스타가 빠르게 늘고 있는 레포 중 AI 에이전트와 관련된 것만 골라 한국어로 요약해 보여드려요.</p>
        </section>

        <section className={styles.section}>
          <h2>데이터 출처와 갱신 주기</h2>
          <ul>
            <li>순위는 GitHub Trending과 GitHub API의 스타 수를 바탕으로 매일 오전 9시(KST)에 갱신해요.</li>
            <li>스타 증가순은 기간 동안 늘어난 스타 수, 급상승순은 작은 레포의 빠른 성장을 우대한 순위예요.</li>
            <li>에이전트 관련 여부와 카테고리는 규칙과 AI가 함께 분류해요.</li>
          </ul>
        </section>

        <section className={styles.section}>
          <h2>요약은 어떻게 만드나요?</h2>
          <p>AI가 각 레포의 README를 읽고 요약해요. 설치 명령과 예시는 README에 실제로 있는 문장만 옮겨요. 정확한 내용은 항상 원문 README에서 확인해 주세요.</p>
        </section>
      </main>
    </>
  );
}
