import { describe, expect, it } from "vitest";
import { formatInterval, parseInterval, resolutionPlan } from "@/lib/intervals";
import { planHistory } from "@/lib/historyPlan";
import { TWELVE_NATIVE_MINUTES } from "@/lib/providers/twelvedata";
import { YAHOO_NATIVE_MINUTES } from "@/lib/providers/yahoo";

describe("intervals", () => {
  it("parses and normalizes typed timeframes", () => {
    expect(formatInterval(parseInterval("3m")!)).toBe("3m");
    expect(formatInterval(parseInterval("7m")!)).toBe("7m");
    expect(formatInterval(parseInterval("45m")!)).toBe("45m");
    expect(formatInterval(parseInterval("120m")!)).toBe("2h");
    expect(formatInterval(parseInterval("2h")!)).toBe("2h");
    expect(formatInterval(parseInterval("3h")!)).toBe("3h");
    expect(formatInterval(parseInterval("6h")!)).toBe("6h");
    expect(formatInterval(parseInterval("24h")!)).toBe("24h");
    expect(formatInterval(parseInterval("2D")!)).toBe("2D");
    expect(formatInterval(parseInterval("1w")!)).toBe("1W");
    expect(parseInterval("0m")).toBeNull();
    expect(parseInterval("1.5h")).toBeNull();
    expect(parseInterval("2x")).toBeNull();
  });

  it("keeps 24h distinct from the forex day", () => {
    expect(formatInterval(parseInterval("24h")!)).not.toBe(formatInterval(parseInterval("1D")!));
  });

  it("uses a native bar when the source has it, and aggregates otherwise", () => {
    expect(resolutionPlan(parseInterval("1D")!, YAHOO_NATIVE_MINUTES)).toMatchObject({
      baseSec: 3600,
      aggregate: true,
      alignment: "forex-day",
    });
    expect(resolutionPlan(parseInterval("1W")!, TWELVE_NATIVE_MINUTES)?.alignment).toBe("forex-week");
    expect(resolutionPlan(parseInterval("4h")!, YAHOO_NATIVE_MINUTES)).toMatchObject({ aggregate: false, baseSec: 4 * 3600 });
    expect(resolutionPlan(parseInterval("3h")!, YAHOO_NATIVE_MINUTES)).toMatchObject({ aggregate: true, baseSec: 3600 });
    expect(resolutionPlan(parseInterval("6h")!, TWELVE_NATIVE_MINUTES)).toMatchObject({ aggregate: true, baseSec: 2 * 3600 });
    expect(resolutionPlan(parseInterval("45m")!, YAHOO_NATIVE_MINUTES)?.baseSec).toBe(15 * 60);
    expect(resolutionPlan(parseInterval("45m")!, TWELVE_NATIVE_MINUTES)).toMatchObject({ aggregate: false, baseSec: 45 * 60 });
    expect(resolutionPlan(parseInterval("7m")!, YAHOO_NATIVE_MINUTES)?.baseSec).toBe(60);
    expect(resolutionPlan(parseInterval("7m")!, [5, 15, 60])).toBeNull();
  });

  it("opens the daily chart on about two years and other charts on a shorter page", () => {
    const now = Date.UTC(2026, 11, 14, 8, 0, 0) / 1000;
    const daily = planHistory(parseInterval("1D")!, { now });
    expect(daily.end - daily.start).toBe(2 * 365 * 86_400);
    expect(daily.limit).toBeGreaterThanOrEqual(700);
    const minute = planHistory(parseInterval("1m")!, { now });
    expect(minute.limit).toBe(500);
    expect(minute.end - minute.start).toBeLessThan(2 * 86_400);
    const older = planHistory(parseInterval("1D")!, { now, before: now - 86_400 });
    expect(older.end - older.start).toBeLessThan(2 * 365 * 86_400);
    expect(older.end).toBe(now - 86_400);
  });
});
