import type { Candle } from "@/lib/types";

export type LinePoint = { time: number; value: number };

export function sma(values: number[], length: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (length < 1) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= length) sum -= values[i - length];
    if (i >= length - 1) out[i] = sum / length;
  }
  return out;
}

/** EMA seeded with the SMA of the first `length` closes. */
export function ema(values: number[], length: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (length < 1 || values.length < length) return out;
  let seed = 0;
  for (let i = 0; i < length; i++) seed += values[i];
  let prev = seed / length;
  out[length - 1] = prev;
  const k = 2 / (length + 1);
  for (let i = length; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** Wilder RSI. */
export function rsi(values: number[], length: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (length < 1 || values.length <= length) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= length; i++) {
    const delta = values[i] - values[i - 1];
    if (delta >= 0) gain += delta;
    else loss -= delta;
  }
  let avgGain = gain / length;
  let avgLoss = loss / length;
  out[length] = rsiValue(avgGain, avgLoss);
  for (let i = length + 1; i < values.length; i++) {
    const delta = values[i] - values[i - 1];
    const g = delta > 0 ? delta : 0;
    const l = delta < 0 ? -delta : 0;
    avgGain = (avgGain * (length - 1) + g) / length;
    avgLoss = (avgLoss * (length - 1) + l) / length;
    out[i] = rsiValue(avgGain, avgLoss);
  }
  return out;
}

function rsiValue(avgGain: number, avgLoss: number): number {
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

export function lineSeries(candles: Candle[], values: (number | null)[]): LinePoint[] {
  const points: LinePoint[] = [];
  for (let i = 0; i < candles.length; i++) {
    const value = values[i];
    if (value != null && Number.isFinite(value)) points.push({ time: candles[i].time, value });
  }
  return points;
}

/**
 * Indicators are always computed on the full candle array. Prepending history
 * changes EMA and RSI (they are seeded from the start of the series), so the
 * chart must replace the whole line rather than keep the previous values.
 */
export function indicatorSeries(
  candles: Candle[],
  prefs: { sma?: number; ema?: number; rsi?: number },
): { sma: LinePoint[]; ema: LinePoint[]; rsi: LinePoint[] } {
  const closes = candles.map((c) => c.close);
  return {
    sma: prefs.sma ? lineSeries(candles, sma(closes, prefs.sma)) : [],
    ema: prefs.ema ? lineSeries(candles, ema(closes, prefs.ema)) : [],
    rsi: prefs.rsi ? lineSeries(candles, rsi(closes, prefs.rsi)) : [],
  };
}
