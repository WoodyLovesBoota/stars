"use client";

import { useId, useState } from "react";
import { ChevronDown, Copy } from "./Icons";
import { useCopy } from "./useCopy";
import styles from "./ClaudeCodeBox.module.scss";

const PREVIEW_LINES = 3;

export function ClaudeCodeBox({ prompt }: { prompt: string }) {
  const [open, setOpen] = useState(false);
  const { copied, copy } = useCopy();
  const preId = useId();
  const lines = prompt.split("\n");
  const collapsible = lines.length > PREVIEW_LINES;
  const shown = open || !collapsible ? prompt : lines.slice(0, PREVIEW_LINES).join("\n");

  return (
    <div className={styles.wrap}>
      <h3 className={styles.title}>Claude Code에 붙여넣기</h3>
      <p className={styles.desc}>Claude Code에 그대로 붙여넣으면 설치부터 첫 실행까지 진행해요. 설치 전에 무엇이 깔리는지 먼저 보여줘요.</p>
      <div className={styles.box}>
        <pre id={preId} className={styles.pre}>{shown}</pre>
        {collapsible && (
          <button type="button" aria-expanded={open} aria-controls={preId} className={styles.toggle} onClick={() => setOpen((v) => !v)}>
            {open ? "접기" : "펼치기"}
            <ChevronDown size={16} className={styles.chevron} data-open={open} />
          </button>
        )}
      </div>
      <div className={styles.copyWrap}>
        <button type="button" className={styles.copyBtn} onClick={() => copy(prompt)}>
          <Copy size={18} />
          복사
        </button>
        <div role="status" className={styles.toast} data-show={copied}>
          {copied && "복사했어요. Claude Code에 붙여넣으세요."}
        </div>
      </div>
    </div>
  );
}
