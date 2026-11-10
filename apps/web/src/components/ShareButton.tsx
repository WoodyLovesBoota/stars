"use client";

import { Share } from "./Icons";
import { useCopy } from "./useCopy";
import styles from "./DetailHeader.module.scss";

export function ShareButton({ title }: { title: string }) {
  const { copied, copy } = useCopy();

  async function onShare() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    await copy(url);
  }

  return (
    <>
      <button type="button" aria-label="링크 공유" className={styles.iconBtn} onClick={onShare}>
        <Share size={20} />
      </button>
      <div role="status" className={styles.toast} data-show={copied}>
        {copied && "링크를 복사했어요."}
      </div>
    </>
  );
}
