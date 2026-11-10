import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import styles from "./not-found.module.scss";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className={styles.main}>
        <h1 className={styles.title}>페이지를 찾을 수 없어요</h1>
        <p className={styles.text}>에이전트 관련 레포가 아니거나 아직 순위에 오른 적 없는 레포예요.</p>
        <Link href="/" className={styles.btn}>트렌드로 돌아가기</Link>
      </main>
    </>
  );
}
