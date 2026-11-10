import type { Readme } from "./types";

/** Fetches the default-branch README via the GitHub REST API. Returns null when the repo has none. */
export async function fetchReadme(fullName: string, token?: string, fetchImpl: typeof fetch = fetch): Promise<Readme | null> {
  const res = await fetchImpl(`https://api.github.com/repos/${fullName}/readme`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "stars-trending-worker",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`README ${fullName}: HTTP ${res.status}`);
  const body = (await res.json()) as { content: string; encoding: string; sha: string };
  const text = body.encoding === "base64" ? Buffer.from(body.content, "base64").toString("utf8") : body.content;
  return { text, sha: body.sha };
}
