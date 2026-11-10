import { CopyButton } from "./CopyButton";
import styles from "./CodeBlock.module.scss";

/** Code box with a copy button in the top-right corner. `variant="example"` reserves top space for the button. */
export function CodeBlock({ code, copyText, variant = "install" }: { code: string; copyText?: string; variant?: "install" | "example" }) {
  return (
    <div className={styles.box}>
      <pre className={styles.pre} data-variant={variant}>{code}</pre>
      <CopyButton text={copyText ?? code} className={styles.copy} />
    </div>
  );
}
