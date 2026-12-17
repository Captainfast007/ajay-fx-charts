import { describe, expect, it } from "vitest";
import { aggregateCandles } from "@/lib/aggregate";
import type { Candle } from "@/lib/types";

function bar(time: number, open: number, high: number, low: number, close: number, volume: number | null = 1): Candle {
  return { time, open, high, low, close, volume };
}

describe("OHLCV aggregation", () => {
  it("folds a 5-minute bucket and skips empty minutes", () => {
    const { candles, alignment } = aggregateCandles(
      [
        bar(120, 2, 2.2, 0.4, 0.8, 2),
        bar(0, 1, 2, 0.5, 1.5, 1),
        bar(60, 1.5, 3, 1.2, 2, null),
        bar(300, 0.8, 0.9, 0.7, 0.85, 4),
      ],
      { count: 5, unit: "minute" },
    );
    expect(alignment).toBe("utc-epoch");
    expect(candles).toEqual([
      { time: 0, open: 1, high: 3, low: 0.4, close: 0.8, volume: 3 },
      { time: 300, open: 0.8, high: 0.9, low: 0.7, close: 0.85, volume: 4 },
    ]);
  });

  it("aligns 7-minute buckets to the unix epoch", () => {
    const candles = aggregateCandles(
      [bar(0, 1, 1, 1, 1), bar(7 * 60 - 1, 1.1, 1.2, 1, 1.15), bar(7 * 60, 2, 2, 2, 2)],
      { count: 7, unit: "minute" },
    ).candles;
    expect(candles.map((c) => c.time)).toEqual([0, 420]);
    expect(candles[0].close).toBe(1.15);
    expect(candles[1].open).toBe(2);
  });

  it("aligns 4h and 3h buckets to UTC epoch hours", () => {
    const hours = [0, 1, 2, 3, 4, 5].map((h) => bar(h * 3600, h, h + 0.5, h - 0.5, h + 0.25, 1));
    const four = aggregateCandles(hours, { count: 4, unit: "hour" }).candles;
    expect(four.map((c) => c.time)).toEqual([0, 4 * 3600]);
    expect(four[0]).toMatchObject({ open: 0, high: 3.5, low: -0.5, close: 3.25, volume: 4 });
    const three = aggregateCandles(hours, { count: 3, unit: "hour" }).candles;
    expect(three.map((c) => c.time)).toEqual([0, 3 * 3600]);
  });

  it("splits the forex day on 17:00 New York, including the 23h spring-forward day", () => {
    const candles = aggregateCandles(
      [bar(Date.parse("2026-03-08T20:00:00Z") / 1000, 1, 1.2, 0.9, 1.1, 5), bar(Date.parse("2026-03-08T21:00:00Z") / 1000, 1.1, 1.4, 1, 1.3, 7)],
      { count: 1, unit: "day" },
    ).candles;
    expect(candles.map((c) => new Date(c.time * 1000).toISOString())).toEqual([
      "2026-03-07T22:00:00.000Z",
      "2026-03-08T21:00:00.000Z",
    ]);
    expect(candles[1].time - candles[0].time).toBe(23 * 3600);
  });

  it("groups two forex days onto the epoch-aligned 2D bucket", () => {
    const candles = aggregateCandles(
      [
        bar(Date.parse("2026-03-07T22:00:00Z") / 1000, 1, 1, 1, 1),
        bar(Date.parse("2026-03-08T21:00:00Z") / 1000, 2, 3, 1.5, 2.5, 4),
        bar(Date.parse("2026-03-09T21:00:00Z") / 1000, 2.5, 2.8, 2.4, 2.6, 6),
      ],
      { count: 2, unit: "day" },
    ).candles;
    expect(new Date(candles[0].time * 1000).toISOString()).toBe("2026-03-06T22:00:00.000Z");
    expect(new Date(candles[1].time * 1000).toISOString()).toBe("2026-03-08T21:00:00.000Z");
    expect(candles[1]).toMatchObject({ open: 2, high: 3, low: 1.5, close: 2.6, volume: 10 });
  });

  it("splits the forex week on Sunday 17:00 New York", () => {
    const candles = aggregateCandles(
      [
        bar(Date.parse("2026-12-14T15:00:00Z") / 1000, 1, 1, 1, 1),
        bar(Date.parse("2026-12-13T22:00:00Z") / 1000, 2, 2, 2, 2),
        bar(Date.parse("2026-12-20T22:00:00Z") / 1000, 3, 3, 3, 3),
      ],
      { count: 1, unit: "week" },
    ).candles;
    expect(candles.map((c) => new Date(c.time * 1000).toISOString())).toEqual([
      "2026-12-13T22:00:00.000Z",
      "2026-12-20T22:00:00.000Z",
    ]);
    expect(candles[0].open).toBe(2);
    expect(candles[0].close).toBe(1);
  });

  it("keeps a null volume when every base bar lacks volume", () => {
    const candles = aggregateCandles([bar(0, 1, 1, 1, 1, null), bar(60, 1, 1, 1, 1, null)], { count: 5, unit: "minute" }).candles;
    expect(candles[0].volume).toBeNull();
  });
});
