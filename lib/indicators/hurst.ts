import { ema } from "@/lib/indicators";
import type { Candle, HurstPrefs } from "@/lib/types";
import { DEFAULT_HURST } from "@/lib/types";

const LAGS = [1, 2, 4, 8, 16] as const;
const LN2 = Math.log(2);
const ZERO = 1e-12;

export type HurstRegime = "trending" | "random" | "mean-reverting";
export type HurstDirection = "Uptrend" | "Downtrend" | "No clear direction";

export type HurstPoint = {
  time: number;
  value: number;
  regime: HurstRegime;
};

export type HurstVerdict = {
  h: number | null;
  regime: HurstRegime | null;
  direction: HurstDirection;
  text: string;
};

function clampPrefs(prefs: HurstPrefs): HurstPrefs {
  const lookback = Math.max(50, Math.min(1000, Math.trunc(prefs.lookback) || DEFAULT_HURST.lookback));
  const smoothing = Math.max(1, Math.min(50, Math.trunc(prefs.smoothing) || DEFAULT_HURST.smoothing));
  let upper = Number.isFinite(prefs.upper) ? prefs.upper : DEFAULT_HURST.upper;
  let lower = Number.isFinite(prefs.lower) ? prefs.lower : DEFAULT_HURST.lower;
  upper = Math.min(0.9, Math.max(0.51, upper));
  lower = Math.min(0.49, Math.max(0.1, lower));
  if (lower >= upper) {
    lower = DEFAULT_HURST.lower;
    upper = DEFAULT_HURST.upper;
  }
  return { ...DEFAULT_HURST, ...prefs, lookback, smoothing, upper, lower, emaCheck: prefs.emaCheck !== false };
}

/** Sample standard deviation, ddof = 1. */
export function sampleStdev(values: number[]): number {
  const n = values.length;
  if (n < 2) return Number.NaN;
  let sum = 0;
  for (const value of values) sum += value;
  const mean = sum / n;
  let sq = 0;
  for (const value of values) {
    const d = value - mean;
    sq += d * d;
  }
  return Math.sqrt(sq / (n - 1));
}

/** Ordinary least-squares slope of y against x. */
export function leastSquaresSlope(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 2 || ys.length !== n) return Number.NaN;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i];
    sy += ys[i];
  }
  const mx = sx / n;
  const my = sy / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    num += dx * (ys[i] - my);
    den += dx * dx;
  }
  return den > 0 ? num / den : Number.NaN;
}

/**
 * Closed-form slope of ln(s_k) against ln(k) for k in {1, 2, 4, 8, 16}.
 * ln(s_4) drops out because the lags are symmetric around ln(4).
 */
export function hurstSlope(s1: number, s2: number, s8: number, s16: number): number {
  if (![s1, s2, s8, s16].every((value) => value > ZERO)) return Number.NaN;
  return (-2 * Math.log(s1) - Math.log(s2) + Math.log(s8) + 2 * Math.log(s16)) / (10 * LN2);
}

export function hurstRegime(h: number, prefs: Pick<HurstPrefs, "upper" | "lower"> = DEFAULT_HURST): HurstRegime {
  if (h >= prefs.upper) return "trending";
  if (h <= prefs.lower) return "mean-reverting";
  return "random";
}

export function emaDirection(close: number, ema9: number | null, ema20: number | null, ema50: number | null): HurstDirection {
  if (ema9 == null || ema20 == null || ema50 == null) return "No clear direction";
  if (close > ema9 && ema9 > ema20 && ema20 > ema50) return "Uptrend";
  if (close < ema9 && ema9 < ema20 && ema20 < ema50) return "Downtrend";
  return "No clear direction";
}

export function hurstVerdict(
  h: number | null,
  direction: HurstDirection,
  prefs: Pick<HurstPrefs, "upper" | "lower" | "emaCheck"> = DEFAULT_HURST,
): HurstVerdict {
  if (h == null || !Number.isFinite(h)) {
    return { h: null, regime: null, direction, text: "H — warming up" };
  }
  const regime = hurstRegime(h, prefs);
  const shown = h.toFixed(2);
  if (regime === "mean-reverting") {
    return { h, regime, direction, text: `H ${shown} - Reversal / range` };
  }
  if (regime === "random") {
    return { h, regime, direction, text: `H ${shown} - No edge - avoid trend trade` };
  }
  if (!prefs.emaCheck) {
    return { h, regime, direction, text: `H ${shown} - TREND OK` };
  }
  if (direction === "No clear direction") {
    return { h, regime, direction, text: `H ${shown} - Trending nature - wait for EMA alignment` };
  }
  return { h, regime, direction, text: `H ${shown} - TREND OK - ${direction}` };
}

function lagStdev(lr: number[], end: number, lag: number, lookback: number): number {
  const diffs: number[] = [];
  const start = end - lookback + 1;
  for (let i = start; i <= end; i++) {
    if (i - lag < 0) return Number.NaN;
    diffs.push(lr[i] - lr[i - lag]);
  }
  return sampleStdev(diffs);
}

/**
 * Hurst exponent from close prices.
 * Output is null until lookback + 16 bars exist. A zero lag stdev yields null.
 */
export function hurstSeries(candles: Candle[], rawPrefs: HurstPrefs = DEFAULT_HURST): (number | null)[] {
  const prefs = clampPrefs(rawPrefs);
  const n = candles.length;
  const out: (number | null)[] = Array(n).fill(null);
  if (n < prefs.lookback + 16) return out;

  const lr = candles.map((candle) => (candle.close > 0 ? Math.log(candle.close) : Number.NaN));
  const raw: (number | null)[] = Array(n).fill(null);
  for (let t = prefs.lookback + 15; t < n; t++) {
    if (!Number.isFinite(lr[t])) continue;
    const stdevs = LAGS.map((lag) => lagStdev(lr, t, lag, prefs.lookback));
    if (stdevs.some((value) => !(value > ZERO))) continue;
    const slope = hurstSlope(stdevs[0], stdevs[1], stdevs[3], stdevs[4]);
    raw[t] = Number.isFinite(slope) ? slope : null;
  }

  if (prefs.smoothing <= 1) {
    for (let i = 0; i < n; i++) out[i] = raw[i];
    return out;
  }

  const finite = raw.map((value) => (value == null ? Number.NaN : value));
  // EMA() skips leading nulls only if we feed a dense tail. Smooth the finite suffix.
  const first = finite.findIndex((value) => Number.isFinite(value));
  if (first < 0) return out;
  const tail = finite.slice(first).map((value) => (Number.isFinite(value) ? value : 0));
  const smoothed = ema(tail, prefs.smoothing);
  for (let i = 0; i < smoothed.length; i++) {
    const value = smoothed[i];
    out[first + i] = value == null || !Number.isFinite(raw[first + i] ?? Number.NaN) ? null : value;
  }
  return out;
}

export function hurstPoints(candles: Candle[], values: (number | null)[], prefs: HurstPrefs): HurstPoint[] {
  const points: HurstPoint[] = [];
  for (let i = 0; i < candles.length; i++) {
    const value = values[i];
    if (value == null || !Number.isFinite(value)) continue;
    points.push({ time: candles[i].time, value, regime: hurstRegime(value, prefs) });
  }
  return points;
}

export function latestHurstVerdict(candles: Candle[], prefs: HurstPrefs): HurstVerdict {
  const values = hurstSeries(candles, prefs);
  const h = values.length ? values[values.length - 1] : null;
  const closes = candles.map((candle) => candle.close);
  const e9 = ema(closes, 9);
  const e20 = ema(closes, 20);
  const e50 = ema(closes, 50);
  const last = candles.length - 1;
  const direction = last >= 0 ? emaDirection(candles[last].close, e9[last], e20[last], e50[last]) : "No clear direction";
  return hurstVerdict(h, direction, prefs);
}
