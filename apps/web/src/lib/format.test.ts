import { describe, expect, it } from "vitest";
import { addDays, formatCount, formatGain, formatKoreanDate, todayKst } from "./format";

describe("format", () => {
  it("formatCount", () => {
    expect(formatCount(1240)).toBe("1,240");
    expect(formatCount(24100)).toBe("24.1k");
    expect(formatCount(30000)).toBe("30k");
  });
  it("formatGain", () => {
    expect(formatGain(980)).toBe("+980");
    expect(formatGain(null)).toBe("—");
  });
  it("formatKoreanDate", () => {
    expect(formatKoreanDate("2026-11-09")).toBe("11월 9일");
  });
  it("todayKst crosses midnight UTC", () => {
    expect(todayKst(new Date("2026-11-09T15:30:00Z"))).toBe("2026-11-10");
    expect(todayKst(new Date("2026-11-09T14:30:00Z"))).toBe("2026-11-09");
  });
  it("addDays", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});
