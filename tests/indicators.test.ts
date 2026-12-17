import { describe, expect, it } from "vitest";
import { ema, indicatorSeries, rsi, sma } from "@/lib/indicators";
import { mergeCandles } from "@/lib/mergeCandles";
import type { Candle } from "@/lib/types";

function bars(closes: number[]): Candle[] {
  return closes.map((close, i) => ({ time: i * 60, open: close, high: close, low: close, close, volume: null }));
}

describe("indicators", () => {
  it("computes SMA and a seeded EMA", () => {
    expect(sma([1, 2, 3, 4], 2)).toEqual([null, 1.5, 2.5, 3.5]);
    const series = ema([1, 2, 3, 4, 5], 3);
    expect(series[0]).toBeNull();
    expect(series[2]).toBeCloseTo(2);
    expect(series[4]).toBeGreaterThan(series[3]!);
  });

  it("recomputes EMA and RSI from the full series after older bars are prepended", () => {
    const older = bars([1, 2, 3, 4, 8, 2, 1, 3, 5, 4, 6, 7]);
    const recent = bars([2, 2, 3, 1, 4, 5, 5, 6, 4, 3, 2, 8]).map((c) => ({ ...c, time: c.time + 10_000 }));
    const merged = mergeCandles(older, recent);
    const full = indicatorSeries(merged, { ema: 5, rsi: 5 });
    const recentOnly = indicatorSeries(recent, { ema: 5, rsi: 5 });
    const recomputed = indicatorSeries(mergeCandles(recent, older), { ema: 5, rsi: 5 });
    expect(recomputed).toEqual(full);
    const last = full.ema[full.ema.length - 1];
    const lastRecent = recentOnly.ema[recentOnly.ema.length - 1];
    expect(last.value).not.toBeCloseTo(lastRecent.value);
    expect(rsi(merged.map((c) => c.close), 5).at(-1)).toBeCloseTo(full.rsi.at(-1)!.value);
  });
});
