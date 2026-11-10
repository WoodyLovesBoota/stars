import { describe, expect, it } from "vitest";
import { createGitHubClient } from "../src/github";

function raw(name: string) {
  return {
    id: `id-${name}`,
    nameWithOwner: name,
    description: null,
    homepageUrl: "",
    createdAt: "2025-01-01T00:00:00Z",
    stargazerCount: 10,
    forkCount: 1,
    primaryLanguage: { name: "Go" },
    repositoryTopics: { nodes: [{ topic: { name: "ai-agent" } }] },
    readme0: null,
    readme1: { oid: "abc" },
    readme2: null,
  };
}

/** Fake GraphQL endpoint: answers repository aliases, fails with `status` while `shouldFail(count)` is true. */
function fakeFetch(shouldFail: (aliasCount: number, call: number) => number | null) {
  let call = 0;
  const calls: number[] = [];
  const f = async (_url: string | URL | Request, init?: RequestInit) => {
    call++;
    const { query } = JSON.parse(String(init?.body)) as { query: string };
    const names = [...query.matchAll(/owner: "([^"]+)", name: "([^"]+)"/g)].map((m) => `${m[1]}/${m[2]}`);
    calls.push(names.length);
    const status = shouldFail(names.length, call);
    if (status) return new Response("<html>bad gateway</html>", { status });
    const data = Object.fromEntries(names.map((n, i) => [`r${i}`, raw(n)]));
    return Response.json({ data });
  };
  return { f: f as typeof fetch, calls };
}

const quiet = { backoffMs: () => 0, log: () => {} };

describe("GitHub client", () => {
  it("maps fields and picks the first README hit", async () => {
    const { f } = fakeFetch(() => null);
    const [r] = await createGitHubClient("t", f, quiet).fetchByNames(["a/b"]);
    expect(r).toEqual({ id: "id-a/b", fullName: "a/b", description: null, topics: ["ai-agent"], language: "Go", homepage: null, createdAt: "2025-01-01T00:00:00Z", stars: 10, forks: 1, readmeSha: "abc" });
  });

  it("retries a transient 502", async () => {
    const { f, calls } = fakeFetch((_n, call) => (call === 1 ? 502 : null));
    const out = await createGitHubClient("t", f, quiet).fetchByNames(["a/b", "c/d"]);
    expect(out).toHaveLength(2);
    expect(calls).toEqual([2, 2]);
  });

  it("splits a batch that keeps failing and skips a single bad repo", async () => {
    // Batches larger than 4 always 502; the repo "bad/one" always 502s.
    const names = Array.from({ length: 8 }, (_, i) => `o/r${i}`).concat("bad/one");
    const { f } = fakeFetch((n) => (n > 4 ? 502 : null));
    const client = createGitHubClient(
      "t",
      (async (url: string | URL | Request, init?: RequestInit) =>
        String(init?.body).includes('\\"bad\\"') ? new Response("", { status: 502 }) : f(url, init)) as typeof fetch,
      quiet,
    );
    const out = await client.fetchByNames(names);
    expect(out.map((r) => r.fullName).sort()).toEqual(names.filter((n) => n !== "bad/one").sort());
  });

  it("does not retry client errors", async () => {
    const { f, calls } = fakeFetch(() => 401);
    await expect(createGitHubClient("t", f, quiet).fetchByNames(["a/b"])).rejects.toThrow(/HTTP 401/);
    expect(calls).toHaveLength(1);
  });
});
