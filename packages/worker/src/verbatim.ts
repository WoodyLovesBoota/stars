const normalize = (s: string) => s.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "");

/**
 * install/example must be strings that actually appear in the README (CLAUDE.md §7).
 * Each non-empty line has to appear in the README, and the whole block in order when possible.
 * Returns the trimmed value, or "" when it is not found.
 */
export function keepIfInReadme(value: string, readme: string): string {
  const v = normalize(value).trim();
  if (!v) return "";
  const r = normalize(readme);
  if (r.includes(v)) return v;
  const lines = v.split("\n").map((l) => l.trim()).filter(Boolean);
  return lines.length > 0 && lines.every((l) => r.includes(l)) ? v : "";
}
