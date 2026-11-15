"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CATEGORIES, type Period } from "@stars/shared";
import { formatKoreanDate } from "@/lib/format";
import { ChevronDown, Info } from "./Icons";
import { RepoCard } from "./RepoCard";
import type { BoardData } from "./types";
import styles from "./TrendBoard.module.scss";

const PERIOD_TABS: { id: Period; label: string; unit: string }[] = [
  { id: "daily", label: "데일리", unit: "오늘" },
  { id: "weekly", label: "위클리", unit: "이번 주" },
  { id: "monthly", label: "먼슬리", unit: "이번 달" },
];
const SORTS = [
  { id: "stars", label: "스타 증가순" },
  { id: "hot", label: "급상승순" },
] as const;
type Sort = (typeof SORTS)[number]["id"];

const PAGE = 6;

export function TrendBoard({ data, today }: { data: BoardData; today: string }) {
  const [period, setPeriod] = useState<Period>("daily");
  const [sort, setSort] = useState<Sort>("stars");
  const [category, setCategory] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [tipOpen, setTipOpen] = useState(false);
  const tipId = useId();
  const panelId = useId();
  const tipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!tipOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setTipOpen(false);
    const onClick = (e: MouseEvent) => {
      if (!tipRef.current?.contains(e.target as Node)) setTipOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [tipOpen]);

  const tab = PERIOD_TABS.find((p) => p.id === period)!;
  const current = data[period];

  const ranked = useMemo(() => {
    const list = current.cards.filter((c) => category === null || c.category === category);
    const key = sort === "hot" ? (c: (typeof list)[number]) => c.hot : (c: (typeof list)[number]) => c.gain;
    return [...list].sort((a, b) => key(b) - key(a) || a.dbRank - b.dbRank);
  }, [current.cards, category, sort]);

  const visible = expanded ? ranked : ranked.slice(0, PAGE);
  const isStale = current.date !== null && current.date < today;
  const noData = current.date === null || current.cards.length === 0;

  function pickPeriod(p: Period) {
    setPeriod(p);
    setExpanded(false);
  }
  function pickCategory(slug: string | null) {
    setCategory(slug);
    setExpanded(false);
  }

  return (
    <div className={styles.board}>
      <div role="tablist" aria-label="기간" className={styles.tabs}>
        {PERIOD_TABS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={p.id === period}
            aria-controls={panelId}
            className={styles.tab}
            onClick={() => pickPeriod(p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className={styles.sortRow} ref={tipRef}>
        <div role="group" aria-label="정렬" className={styles.segment}>
          {SORTS.map((o) => (
            <button key={o.id} type="button" aria-pressed={o.id === sort} className={styles.segmentBtn} onClick={() => setSort(o.id)}>
              {o.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="급상승순 설명"
          aria-expanded={tipOpen}
          aria-describedby={tipOpen ? tipId : undefined}
          className={styles.infoBtn}
          onClick={() => setTipOpen((v) => !v)}
        >
          <Info size={18} />
        </button>
        {tipOpen && (
          <div role="tooltip" id={tipId} className={styles.tooltip}>
            급상승순은 작은 레포의 빠른 성장을 우대한 순위예요.
          </div>
        )}
      </div>

      <div role="group" aria-label="카테고리" className={styles.chips}>
        <button type="button" aria-pressed={category === null} className={styles.chip} onClick={() => pickCategory(null)}>
          전체
        </button>
        {CATEGORIES.map((c) => (
          <button key={c.slug} type="button" aria-pressed={category === c.slug} className={styles.chip} onClick={() => pickCategory(c.slug)}>
            {c.label}
          </button>
        ))}
      </div>

      {isStale && current.date && (
        <div role="status" className={styles.stale}>
          <Info size={16} className={styles.staleIcon} />
          <span>오늘 데이터 수집 전이에요. {formatKoreanDate(current.date)} 기준으로 보여드려요.</span>
        </div>
      )}

      {current.date && <p className={styles.updated}>{formatKoreanDate(current.date)} 오전 9시 기준 · 매일 갱신</p>}

      <section id={panelId} role="tabpanel" aria-label="랭킹" className={styles.list}>
        {noData ? (
          <div className={styles.empty}>
            <p>아직 수집된 순위가 없어요. 매일 오전 9시에 갱신돼요.</p>
          </div>
        ) : ranked.length === 0 ? (
          <div className={styles.empty}>
            <p>이 카테고리는 {tab.unit} 순위에 없어요.</p>
            <button type="button" className={styles.secondaryBtn} onClick={() => pickCategory(null)}>
              전체 보기
            </button>
          </div>
        ) : (
          <>
            {visible.map((card, i) => (
              <RepoCard key={card.id} card={card} rank={i + 1} unit={tab.unit} />
            ))}
            {!expanded && ranked.length > PAGE && (
              <button type="button" className={styles.moreBtn} onClick={() => setExpanded(true)}>
                더 보기
                <ChevronDown size={16} />
              </button>
            )}
            <p className={styles.note}>
              AI가 README를 바탕으로 요약했어요. 데이터 출처와 갱신 주기는 <Link href="/about">소개</Link>에서 볼 수 있어요.
            </p>
          </>
        )}
      </section>
    </div>
  );
}
