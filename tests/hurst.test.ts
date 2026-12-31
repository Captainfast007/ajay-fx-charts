import { describe, expect, it } from "vitest";
import { emaDirection, hurstSlope, hurstVerdict, leastSquaresSlope, hurstSeries } from "@/lib/indicators/hurst";
import { DEFAULT_HURST, type Candle } from "@/lib/types";

function bars(closes: number[]): Candle[] {
  return closes.map((close, i) => ({ time: i * 86_400, open: close, high: close, low: close, close, volume: null }));
}

function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function walk(kind: "random" | "trend" | "revert", n: number, seed: number): number[] {
  const next = rng(seed);
  const closes = [1];
  let shock = 0;
  for (let i = 1; i < n; i++) {
    const noise = (next() - 0.5) * 0.01;
    if (kind === "random") shock = noise;
    else if (kind === "trend") shock = 0.85 * shock + noise;
    else shock = -0.85 * shock + noise;
    closes.push(closes[i - 1] * Math.exp(shock));
  }
  return closes;
}

describe("Hurst trend filter", () => {
  it("matches a generic least-squares slope on the five lags", () => {
    const s = [0.01, 0.014, 0.019, 0.027, 0.038];
    const xs = [1, 2, 4, 8, 16].map((k) => Math.log(k));
    const ys = s.map((value) => Math.log(value));
    expect(hurstSlope(s[0], s[1], s[3], s[4])).toBeCloseTo(leastSquaresSlope(xs, ys), 12);
  });

  it("stays empty until lookback + 16 bars exist", () => {
    const closes = walk("random", DEFAULT_HURST.lookback + 16, 7);
    const short = hurstSeries(bars(closes.slice(0, -1)), DEFAULT_HURST);
    expect(short.every((value) => value == null)).toBe(true);
    const ready = hurstSeries(bars(closes), DEFAULT_HURST);
    expect(ready.slice(0, -1).every((value) => value == null)).toBe(true);
    expect(ready.at(-1)).not.toBeNull();
  });

  it("reads a random walk near 0.5, persistence above 0.55, and anti-persistence below 0.45", () => {
    const last = (kind: "random" | "trend" | "revert") => hurstSeries(bars(walk(kind, 800, 11)), DEFAULT_HURST).at(-1)!;
    const random = last("random");
    const trend = last("trend");
    const revert = last("revert");
    expect(random).toBeGreaterThan(0.4);
    expect(random).toBeLessThan(0.6);
    expect(trend).toBeGreaterThan(0.55);
    expect(revert).toBeLessThan(0.45);
  });

  it("returns null when a lag standard deviation is zero", () => {
    const flat = bars(Array(DEFAULT_HURST.lookback + 20).fill(1.25));
    expect(hurstSeries(flat, DEFAULT_HURST).every((value) => value == null)).toBe(true);
  });

  it("labels TREND OK only when H is trending and the EMAs agree", () => {
    expect(hurstVerdict(0.62, "Uptrend").text).toBe("H 0.62 - TREND OK - Uptrend");
    expect(hurstVerdict(0.58, "No clear direction").text).toBe("H 0.58 - Trending nature - wait for EMA alignment");
    expect(hurstVerdict(0.5, "Uptrend").text).toBe("H 0.50 - No edge - avoid trend trade");
    expect(hurstVerdict(0.34, "Downtrend").text).toBe("H 0.34 - Reversal / range");
    expect(hurstVerdict(0.62, "No clear direction", { ...DEFAULT_HURST, emaCheck: false }).text).toBe("H 0.62 - TREND OK");
    expect(emaDirection(1.2, 1.1, 1.05, 1.0)).toBe("Uptrend");
    expect(emaDirection(0.9, 1.0, 1.05, 1.1)).toBe("Downtrend");
    expect(emaDirection(1.1, 1.1, 1.05, 1.0)).toBe("No clear direction");
  });
});
