"use client";

import { Check, Copy } from "./Icons";
import { useCopy } from "./useCopy";
import styles from "./CopyButton.module.scss";

export function CopyButton({ text, label = "복사", className }: { text: string; label?: string; className?: string }) {
  const { copied, copy } = useCopy();
  return (
    <button type="button" className={`${styles.btn} ${className ?? ""}`} onClick={() => copy(text)}>
      {copied ? <Check size={14} /> : <Copy size={14} />}
      <span aria-live="polite">{copied ? "복사됨" : label}</span>
    </button>
  );
}
