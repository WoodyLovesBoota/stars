import type { StarSnapshotRow } from "@stars/shared";
import { formatCount, formatKoreanDate } from "@/lib/format";
import styles from "./StarChart.module.scss";

export const MIN_CHART_POINTS = 7;

const W = 304;
const H = 140;
const TOP = 16;
const BOTTOM = 120;
const PAD_X = 4;

export function StarChart({ snapshots }: { snapshots: StarSnapshotRow[] }) {
  const first = snapshots[0];
  const last = snapshots.at(-1);
  if (snapshots.length < MIN_CHART_POINTS || !first || !last) {
    return (
      <div className={styles.placeholder}>
        <span className={styles.phTitle}>데이터 수집 중</span>
        <span className={styles.phSub}>{MIN_CHART_POINTS}일 이상 쌓이면 추이를 보여드려요.</span>
      </div>
    );
  }

  const values = snapshots.map((s) => s.stars);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = (W - PAD_X * 2) / (snapshots.length - 1);
  const pts = snapshots.map((s, i) => [PAD_X + i * step, BOTTOM - ((s.stars - min) / span) * (BOTTOM - TOP)] as const);
  const [lx, ly] = pts.at(-1)!;
  const label = `최근 ${snapshots.length}일 총 스타 추이: ${formatCount(first.stars)}에서 ${formatCount(last.stars)}로 ${last.stars >= first.stars ? "증가" : "감소"}`;

  return (
    <div className={styles.box}>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className={styles.svg}>
        {[TOP, (TOP + BOTTOM) / 2, BOTTOM].map((y) => (
          <line key={y} x1={0} x2={W} y1={y} y2={y} className={styles.grid} />
        ))}
        <polyline points={pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} className={styles.line} />
        <circle cx={lx} cy={ly} r={3.5} className={styles.dot} />
      </svg>
      <div className={styles.axis}>
        <span>{formatKoreanDate(first.date)} · {formatCount(first.stars)}</span>
        <span>{formatKoreanDate(last.date)} · {formatCount(last.stars)}</span>
      </div>
    </div>
  );
}
