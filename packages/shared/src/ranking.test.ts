import { describe, expect, it } from "vitest";
import { hotScore } from "./ranking";
import { addDays, todayKst } from "./dates";

describe("hotScore", () => {
  it("favors small repos for the same gain", () => {
    expect(hotScore(500, 1000)).toBeGreaterThan(hotScore(500, 100000));
  });
  it("is 0 for no gain", () => {
    expect(hotScore(0, 100)).toBe(0);
    expect(hotScore(-5, 100)).toBe(0);
  });
  it("matches the formula", () => {
    expect(hotScore(100, 0)).toBeCloseTo(100 * Math.log10(101));
  });
});

describe("dates", () => {
  it("todayKst crosses midnight UTC", () => {
    expect(todayKst(new Date("2026-11-09T15:30:00Z"))).toBe("2026-11-10");
  });
  it("addDays", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});
