import type { GitHubClient, RepoInfo } from "./types";

const API = "https://api.github.com";
const NAME_BATCH = 40;
const ID_BATCH = 100;
const README_PATHS = ["README.md", "readme.md", "Readme.md", "README.MD", "README", "README.rst", "README.txt"];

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

export function createGitHubClient(token: string, fetchImpl: typeof fetch = fetch): GitHubClient {
  const headers = {
    Authorization: `Bearer ${token}`,
    "User-Agent": "stars-trending-collector",
    Accept: "application/vnd.github+json",
  };

  async function graphql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    const res = await fetchImpl(`${API}/graphql`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    if (!res.ok) throw new Error(`GitHub GraphQL HTTP ${res.status}: ${await res.text()}`);
    const body = (await res.json()) as { data?: T; errors?: { type?: string; message: string }[] };
    // NOT_FOUND for deleted/renamed repos is expected; data for the rest is still returned.
    const fatal = body.errors?.filter((e) => e.type !== "NOT_FOUND") ?? [];
    if (fatal.length > 0 || !body.data) {
      throw new Error(`GitHub GraphQL: ${(fatal.length ? fatal : body.errors ?? []).map((e) => e.message).join("; ")}`);
    }
    for (const e of body.errors ?? []) console.warn(`[github] ${e.message}`);
    return body.data;
  }

  return {
    async fetchByNames(fullNames) {
      const out: RepoInfo[] = [];
      for (const batch of chunk(fullNames, NAME_BATCH)) {
        const parts = batch.map((full, i) => {
          const [owner, name] = full.split("/");
          return `r${i}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { ${FIELDS} }`;
        });
        const data = await graphql<Record<string, RawRepo | null>>(`query { ${parts.join("\n")} }`);
        for (const r of Object.values(data)) if (r) out.push(toRepoInfo(r));
      }
      return out;
    },

    async fetchByIds(ids) {
      const out: RepoInfo[] = [];
      for (const batch of chunk(ids, ID_BATCH)) {
        const data = await graphql<{ nodes: (RawRepo | null)[] }>(
          `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Repository { ${FIELDS} } } }`,
          { ids: batch },
        );
        for (const r of data.nodes) if (r?.nameWithOwner) out.push(toRepoInfo(r));
      }
      return out;
    },

    async search(query) {
      const url = `${API}/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=100`;
      const res = await fetchImpl(url, { headers });
      if (!res.ok) throw new Error(`GitHub search HTTP ${res.status}: ${await res.text()}`);
      const body = (await res.json()) as { items: { full_name: string }[] };
      return body.items.map((i) => i.full_name);
    },
  };
}
