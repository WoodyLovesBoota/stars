import { SiteHeader } from "@/components/SiteHeader";
import { SkeletonList } from "@/components/SkeletonList";
import styles from "./loading.module.scss";

export default function Loading() {
  return (
    <>
      <SiteHeader />
      <section aria-label="랭킹" aria-busy="true" className={styles.list}>
        <SkeletonList />
      </section>
    </>
  );
}
