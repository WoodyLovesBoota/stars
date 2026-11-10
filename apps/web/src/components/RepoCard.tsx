import Link from "next/link";
import { formatCount, formatGain } from "@/lib/format";
import { StarFilled, StarOutline } from "./Icons";
import type { CardVM } from "./types";
import styles from "./RepoCard.module.scss";

function rankChange(c: CardVM): { text: string; aria: string; tone: "up" | "down" | "flat" } | null {
  if (c.prevRank === null) return null;
  const d = c.prevRank - c.dbRank;
  if (d > 0) return { text: `▲${d}`, aria: `${d}계단 상승`, tone: "up" };
  if (d < 0) return { text: `▼${-d}`, aria: `${-d}계단 하락`, tone: "down" };
  return { text: "–", aria: "순위 변동 없음", tone: "flat" };
}

export function RepoCard({ card, rank, unit }: { card: CardVM; rank: number; unit: string }) {
  const change = rankChange(card);
  const pending = !card.tagline;
  return (
    <Link href={card.href} className={styles.card}>
      <div className={styles.top}>
        <span className={styles.rank}>{rank}</span>
        {change ? (
          <span className={styles.change} data-tone={change.tone} aria-label={change.aria}>{change.text}</span>
        ) : (
          <span className={styles.new} aria-label="신규 진입">NEW</span>
        )}
        <span className={styles.spacer} />
        <span className={styles.gain}>{formatGain(card.gain)}<StarFilled size={16} /></span>
        <span className={styles.unit}>{unit}</span>
      </div>

      <div className={styles.titleRow}>
        <span className={styles.title}>
          <span className={styles.owner}>{card.owner}/</span>
          <span className={styles.name}>{card.name}</span>
        </span>
        {card.categoryLabel && <span className={styles.cat}>{card.categoryLabel}</span>}
      </div>

      {pending ? (
        card.description && <p className={styles.desc}>{card.description}</p>
      ) : (
        <p className={styles.tagline}>{card.tagline}</p>
      )}

      <div className={styles.meta}>
        <span className={styles.stars}><StarOutline size={12} />{card.totalStars == null ? "—" : formatCount(card.totalStars)}</span>
        {card.language && (
          <>
            <span aria-hidden="true">·</span>
            <span>{card.language}</span>
          </>
        )}
        {pending && <span className={styles.pending}>요약 준비 중</span>}
        {card.streakDays >= 3 && <span className={styles.chip}>{card.streakDays}일 연속</span>}
        {card.skillCount > 0 && <span className={styles.chip}>스킬 {formatCount(card.skillCount)}개</span>}
      </div>
    </Link>
  );
}
