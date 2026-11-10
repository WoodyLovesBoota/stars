export function formatCount(n: number): string {
  if (n >= 10000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return n.toLocaleString("en-US");
}

export function formatGain(n: number | null | undefined): string {
  if (n == null) return "—";
  return `+${formatCount(n)}`;
}

/** "2026-11-10" → "11월 10일" */
export function formatKoreanDate(isoDate: string): string {
  const [, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  return `${m}월 ${d}일`;
}

export { addDays, todayKst } from "@stars/shared";

export function splitFullName(fullName: string): { owner: string; name: string } {
  const i = fullName.indexOf("/");
  return { owner: fullName.slice(0, i), name: fullName.slice(i + 1) };
}

export function githubUrl(fullName: string): string {
  return `https://github.com/${fullName}`;
}
