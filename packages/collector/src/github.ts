import type { GitHubClient, RepoInfo } from "./types";

const API = "https://api.github.com";
const NAME_BATCH = 15;
const ID_BATCH = 30;
const README_PATHS = ["README.md", "readme.md", "README"];
const RETRIES = 2;

export class GitHubHttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const isTransient = (e: unknown) => e instanceof GitHubHttpError && (e.status >= 500 || e.status === 429);

const FIELDS = `
  id
  nameWithOwner
  description
  homepageUrl
  createdAt
  stargazerCount
  forkCount
  primaryLanguage { name }
  repositoryTopics(first: 20) { nodes { topic { name } } }
  ${README_PATHS.map((p, i) => `readme${i}: object(expression: ${JSON.stringify(`HEAD:${p}`)}) { oid }`).join("\n  ")}
`;

interface RawRepo {
  id: string;
  nameWithOwner: string;
  description: string | null;
  homepageUrl: string | null;
  createdAt: string;
  stargazerCount: number;
  forkCount: number;
  primaryLanguage: { name: string } | null;
  repositoryTopics: { nodes: { topic: { name: string } }[] };
  [readme: `readme${number}`]: { oid: string } | null;
}

export function toRepoInfo(r: RawRepo): RepoInfo {
  let readmeSha: string | null = null;
  for (let i = 0; i < README_PATHS.length; i++) {
    const o = r[`readme${i}`];
    if (o?.oid) {
      readmeSha = o.oid;
      break;
    }
  }
  return {
    id: r.id,
    fullName: r.nameWithOwner,
    description: r.description,
    topics: r.repositoryTopics.nodes.map((n) => n.topic.name),
    language: r.primaryLanguage?.name ?? null,
    homepage: r.homepageUrl || null,
    createdAt: r.createdAt,
    stars: r.stargazerCount,
    forks: r.forkCount,
    readmeSha,
  };
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export interface GitHubClientOptions {
  /** Delay before retry n (1-based). Overridable for tests. */
  backoffMs?: (attempt: number) => number;
  log?: (msg: string) => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createGitHubClient(token: string, fetchImpl: typeof fetch = fetch, opts: GitHubClientOptions = {}): GitHubClient {
  const backoff = opts.backoffMs ?? ((n) => 2000 * 3 ** (n - 1));
  const log = opts.log ?? console.warn;
  const headers = {
    Authorization: `Bearer ${token}`,
    "User-Agent": "stars-trending-collector",
    Accept: "application/vnd.github+json",
  };

  async function graphql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await graphqlOnce<T>(query, variables);
      } catch (e) {
        if (!isTransient(e) || attempt > RETRIES) throw e;
        log(`[github] ${(e as GitHubHttpError).status}, retry ${attempt}/${RETRIES}`);
        await sleep(backoff(attempt));
      }
    }
  }

  async function graphqlOnce<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    const res = await fetchImpl(`${API}/graphql`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    if (!res.ok) throw new GitHubHttpError(res.status, `GitHub GraphQL HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const body = (await res.json()) as { data?: T; errors?: { type?: string; message: string }[] };
    // NOT_FOUND for deleted/renamed repos is expected; data for the rest is still returned.
    const fatal = body.errors?.filter((e) => e.type !== "NOT_FOUND") ?? [];
    if (fatal.length > 0 || !body.data) {
      throw new Error(`GitHub GraphQL: ${(fatal.length ? fatal : body.errors ?? []).map((e) => e.message).join("; ")}`);
    }
    for (const e of body.errors ?? []) log(`[github] ${e.message}`);
    return body.data;
  }

  /**
   * Runs a batch; when it still fails with a transient error after retries, splits it in half.
   * A single item that keeps failing is skipped with a warning so one repo can't stop the run.
   */
  async function splitOnFailure<I, O>(items: I[], run: (part: I[]) => Promise<O[]>): Promise<O[]> {
    try {
      return await run(items);
    } catch (e) {
      if (!isTransient(e)) throw e;
      if (items.length === 1) {
        log(`[github] skip ${String(items[0])}: ${(e as Error).message}`);
        return [];
      }
      const mid = Math.ceil(items.length / 2);
      return [...(await splitOnFailure(items.slice(0, mid), run)), ...(await splitOnFailure(items.slice(mid), run))];
    }
  }

  return {
    async fetchByNames(fullNames) {
      const out: RepoInfo[] = [];
      for (const batch of chunk(fullNames, NAME_BATCH)) {
        out.push(
          ...(await splitOnFailure(batch, async (part) => {
            const parts = part.map((full, i) => {
              const [owner, name] = full.split("/");
              return `r${i}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { ${FIELDS} }`;
            });
            const data = await graphql<Record<string, RawRepo | null>>(`query { ${parts.join("\n")} }`);
            return Object.values(data).flatMap((r) => (r ? [toRepoInfo(r)] : []));
          })),
        );
      }
      return out;
    },

    async fetchByIds(ids) {
      const out: RepoInfo[] = [];
      for (const batch of chunk(ids, ID_BATCH)) {
        out.push(
          ...(await splitOnFailure(batch, async (part) => {
            const data = await graphql<{ nodes: (RawRepo | null)[] }>(
              `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Repository { ${FIELDS} } } }`,
              { ids: part },
            );
            return data.nodes.flatMap((r) => (r?.nameWithOwner ? [toRepoInfo(r)] : []));
          })),
        );
      }
      return out;
    },

    async search(query) {
      const url = `${API}/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=100`;
      const res = await fetchImpl(url, { headers });
      if (!res.ok) throw new GitHubHttpError(res.status, `GitHub search HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const body = (await res.json()) as { items: { full_name: string }[] };
      return body.items.map((i) => i.full_name);
    },
  };
}
