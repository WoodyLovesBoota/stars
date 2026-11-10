import Link from "next/link";
import { SITE_NAME } from "@/lib/site";
import styles from "./SiteHeader.module.scss";

export function SiteHeader() {
  return (
    <header className={styles.header}>
      <Link href="/" className={styles.brand}>{SITE_NAME}</Link>
      <Link href="/about" className={styles.link}>소개</Link>
    </header>
  );
}
