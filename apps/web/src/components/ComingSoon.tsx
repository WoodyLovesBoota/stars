import { SiteHeader } from "./SiteHeader";
import styles from "./ComingSoon.module.scss";

export function ComingSoon({ title }: { title: string }) {
  return (
    <>
      <SiteHeader />
      <main className={styles.main}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.text}>준비 중이에요. 지금은 트렌드 탭에서 에이전트 레포를 볼 수 있어요.</p>
      </main>
    </>
  );
}
