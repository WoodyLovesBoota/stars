import styles from "./SkeletonList.module.scss";

export function SkeletonList({ count = 6 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={styles.card} aria-hidden="true">
          <div className={styles.row}>
            <div className={styles.bar} style={{ width: 44, height: 18 }} />
            <div className={styles.bar} style={{ width: 104, height: 22 }} />
          </div>
          <div className={styles.bar} style={{ width: "62%", height: 16 }} />
          <div className={styles.bar} style={{ width: "92%", height: 14 }} />
          <div className={styles.bar} style={{ width: "44%", height: 12 }} />
        </div>
      ))}
    </>
  );
}
