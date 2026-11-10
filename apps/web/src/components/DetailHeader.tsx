import Link from "next/link";
import { ArrowLeft } from "./Icons";
import { ShareButton } from "./ShareButton";
import styles from "./DetailHeader.module.scss";

export function DetailHeader({ shareTitle }: { shareTitle: string }) {
  return (
    <header className={styles.header}>
      <Link href="/" aria-label="트렌드로 돌아가기" className={styles.iconBtn}>
        <ArrowLeft size={22} />
      </Link>
      <span className={styles.title}>레포 상세</span>
      <ShareButton title={shareTitle} />
    </header>
  );
}
