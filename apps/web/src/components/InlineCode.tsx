import { Fragment } from "react";

/** Renders `backtick` segments as <code>. */
export function InlineCode({ text, codeClassName }: { text: string; codeClassName?: string }) {
  const parts = text.split(/(`[^`]+`)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("`") && p.endsWith("`") && p.length > 2 ? (
          <code key={i} className={codeClassName}>{p.slice(1, -1)}</code>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}
