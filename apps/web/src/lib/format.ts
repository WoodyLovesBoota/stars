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

/** Today's date in KST as YYYY-MM-DD. */
export function todayKst(now: Date = new Date()): string {
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

/** Shift a YYYY-MM-DD date by n days. */
export function addDays(isoDate: string, n: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function splitFullName(fullName: string): { owner: string; name: string } {
  const i = fullName.indexOf("/");
  return { owner: fullName.slice(0, i), name: fullName.slice(i + 1) };
}

export function githubUrl(fullName: string): string {
  return `https://github.com/${fullName}`;
}
