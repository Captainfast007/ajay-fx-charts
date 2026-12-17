import { describe, expect, it } from "vitest";
import { createSqliteStore } from "@/lib/db/sqlite";
import { loadChartPage, pageFromBase } from "@/lib/historyService";
import { ProviderError, type MarketDataProvider } from "@/lib/providers/types";
import { twelveSeriesParams, TWELVE_MAX_OUTPUT } from "@/lib/providers/twelvedata";
import type { Candle } from "@/lib/types";

class FakeProvider implements MarketDataProvider {
  readonly id = "fake";
  readonly nativeMinutes = [1, 5, 15, 30, 60, 240];
  calls = 0;
  constructor(
    private readonly all: Candle[],
    private readonly cap: number,
  ) {}

  async getCandles(req: { start: number; end: number; maxBars: number }) {
    this.calls += 1;
    const cap = Math.min(this.cap, req.maxBars, TWELVE_MAX_OUTPUT);
    const beforeEnd = this.all.filter((candle) => candle.time < req.end);
    const candles = beforeEnd.length > cap ? beforeEnd.slice(beforeEnd.length - cap) : beforeEnd;
    const truncated = beforeEnd.length > cap;
    const exhausted = !truncated && (candles.length === 0 || candles[0].time <= this.all[0].time);
    return { candles, truncated, exhausted };
  }

  async getQuotes() {
    return [];
  }
}

function hourly(start: number, hours: number): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < hours; i++) {
    const close = 1.1 + Math.sin(i / 12) * 0.01;
    out.push({
      time: start + i * 3600,
      open: close - 0.001,
      high: close + 0.002,
      low: close - 0.002,
      close,
      volume: i % 4 === 0 ? null : 1,
    });
  }
  return out;
}

describe("history loading", () => {
  it("drops an incomplete oldest bucket until history is exhausted", () => {
    const base: Candle[] = [];
    for (let t = 60; t < 600; t += 60) {
      base.push({ time: t, open: 1, high: 1, low: 1, close: 1, volume: 1 });
    }
    const partial = pageFromBase({
      base,
      interval: { count: 5, unit: "minute" },
      endExclusive: 10_000,
      limit: 50,
      exhausted: false,
    });
    expect(partial.candles[0].time).toBe(300);
    expect(partial.hasMore).toBe(true);
    const kept = pageFromBase({ ...partial, base, interval: { count: 5, unit: "minute" }, endExclusive: 10_000, limit: 50, exhausted: true });
    expect(kept.candles[0].time).toBe(0);
  });

  it("loads about two years of daily bars, caches them, then pages older history", async () => {
    const now = Math.floor(Date.now() / 1000);
    const hours = 4 * 365 * 24;
    const start = now - hours * 3600;
    const aligned = start - (start % 3600);
    const provider = new FakeProvider(hourly(aligned, hours), 5000);
    const store = createSqliteStore(":memory:");
    const first = await loadChartPage({
      store,
      provider,
      symbol: "EURUSD",
      interval: { count: 1, unit: "day" },
      now,
    });
    expect(first.candles.length).toBeGreaterThan(600);
    expect(now - first.candles[0].time).toBeGreaterThan(1.8 * 365 * 86_400);
    expect(now - first.candles[0].time).toBeLessThan(2.15 * 365 * 86_400);
    expect(first.hasMore).toBe(true);
    expect(first.source).toBe("aggregated");
    expect(first.alignment).toBe("forex-day");
    const callsAfterFirst = provider.calls;
    expect(callsAfterFirst).toBeGreaterThan(1);
    expect(callsAfterFirst).toBeLessThanOrEqual(5);

    const second = await loadChartPage({
      store,
      provider,
      symbol: "EURUSD",
      interval: { count: 1, unit: "day" },
      now,
    });
    expect(provider.calls).toBe(callsAfterFirst);
    expect(second.candles).toEqual(first.candles);

    const older = await loadChartPage({
      store,
      provider,
      symbol: "EURUSD",
      interval: { count: 1, unit: "day" },
      before: first.candles[0].time,
      now,
    });
    expect(older.candles.length).toBeGreaterThan(0);
    expect(older.candles[older.candles.length - 1].time).toBeLessThan(first.candles[0].time);
    const callsAfterOlder = provider.calls;

    const cachedOlder = await loadChartPage({
      store,
      provider,
      symbol: "EURUSD",
      interval: { count: 1, unit: "day" },
      before: first.candles[0].time,
      now,
    });
    expect(provider.calls).toBe(callsAfterOlder);
    expect(cachedOlder.candles).toEqual(older.candles);

    let cursor = older.candles[0]?.time;
    let guard = 0;
    let hasMore = older.hasMore;
    while (hasMore && cursor && guard < 12) {
      const page = await loadChartPage({
        store,
        provider,
        symbol: "EURUSD",
        interval: { count: 1, unit: "day" },
        before: cursor,
        now,
      });
      hasMore = page.hasMore && page.candles.length > 0;
      if (page.candles.length === 0) break;
      expect(page.candles[page.candles.length - 1].time).toBeLessThan(cursor);
      cursor = page.candles[0].time;
      guard += 1;
    }
    expect(hasMore).toBe(false);
    const callsAtEnd = provider.calls;
    await loadChartPage({
      store,
      provider,
      symbol: "EURUSD",
      interval: { count: 1, unit: "day" },
      before: cursor,
      now,
    });
    expect(provider.calls).toBe(callsAtEnd);
  });
});

describe("Twelve Data request cap", () => {
  it("never asks for more than 5000 bars", () => {
    const params = twelveSeriesParams({
      symbol: "EURUSD",
      intervalSec: 3600,
      end: 1_700_000_000,
      maxBars: 9_000,
      apiKey: "test-key",
    });
    expect(Number(params.get("outputsize"))).toBe(TWELVE_MAX_OUTPUT);
    expect(params.get("symbol")).toBe("EUR/USD");
    expect(params.get("timezone")).toBe("UTC");
    const small = twelveSeriesParams({
      symbol: "USDJPY",
      intervalSec: 60,
      end: 1_700_000_000,
      maxBars: 120,
      apiKey: "test-key",
    });
    expect(small.get("outputsize")).toBe("120");
    expect(small.get("interval")).toBe("1min");
    expect(() =>
      twelveSeriesParams({
        symbol: "US100",
        intervalSec: 3600,
        end: 1_700_000_000,
        maxBars: 10,
        apiKey: "test-key",
      }),
    ).toThrow(ProviderError);
  });
});
