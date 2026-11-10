import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { fetchTrending, parseTrending } from "../src/trending";

const fixture = (p: string) => readFileSync(new URL(`./fixtures/trending-${p}.html`, import.meta.url), "utf8");

describe("parseTrending", () => {
  for (const p of ["daily", "weekly", "monthly"]) {
    it(`parses ${p} fixture`, () => {
      const items = parseTrending(fixture(p));
      expect(items.length).toBeGreaterThan(0);
      items.forEach((it, i) => {
        expect(it.rank).toBe(i + 1);
        expect(it.fullName).toMatch(/^[\w.-]+\/[\w.-]+$/);
        expect(it.starsGained).toBeGreaterThan(0);
      });
    });
  }

  it("reads the first daily row exactly", () => {
    expect(parseTrending(fixture("daily"))[0]).toEqual({ fullName: "anthropics/skills", rank: 1, starsGained: 1038 });
  });

  it("returns [] for unrelated HTML", () => {
    expect(parseTrending("<html><body>nothing</body></html>")).toEqual([]);
  });
});

describe("fetchTrending", () => {
  it("throws when markup yields nothing", async () => {
    const f = vi.fn(async () => new Response("<html></html>", { status: 200 }));
    await expect(fetchTrending("daily", f as unknown as typeof fetch)).rejects.toThrow(/no repositories parsed/);
  });
  it("throws on HTTP error", async () => {
    const f = vi.fn(async () => new Response("", { status: 429 }));
    await expect(fetchTrending("weekly", f as unknown as typeof fetch)).rejects.toThrow(/HTTP 429/);
  });
});
