import { fold } from "@/lib/aggregate";
import { forexDayOpen, nyParts } from "@/lib/fxCalendar";
import type { Candle } from "@/lib/types";

export type Series = (number | null)[];

const DAY_SEC = 86_400;

/** Unix seconds of the forex-day open (17:00 America/New_York) that contains `unixSec`. */
export function forexDayOpenSec(unixSec: number): number {
  return Math.floor(forexDayOpen(new Date(unixSec * 1000)).getTime() / 1000);
}

/**
 * Yahoo (and the app cache) sometimes print a flat hour at Friday 17:00 New York.
 * That timestamp opens the Saturday forex day, which is otherwise empty because
 * spot FX is closed until Sunday 17:00. A zero-range Saturday bar would shrink ATR.
 */
export function isClosedWeekendForexDay(dayOpenSec: number): boolean {
  const weekday = nyParts(new Date(dayOpenSec * 1000)).weekday;
  return weekday === 5 || weekday === 6;
}

function medianStepSec(candles: Candle[]): number {
  if (candles.length < 2) return 0;
  const steps: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const step = candles[i].time - candles[i - 1].time;
    if (step > 0) steps.push(step);
  }
  if (!steps.length) return 0;
  steps.sort((a, b) => a - b);
  return steps[Math.floor(steps.length / 2)];
}

/**
 * Build forex-day candles from the chart series, using the same 17:00 New York
 * open as the app's 1D chart.
 *
 * Yahoo can emit a flat hour at Friday 17:00 New York, which becomes a zero-range
 * Saturday daily candle and would shrink ATR. A 4H bar that opens Sunday 16:00
 * New York is also bucketed onto that Saturday open, but that bar holds the real
 * Sunday session open, so a weekend bucket with range is merged into the next
 * session instead of being counted as its own day.
 */
export function forexDailyCandles(candles: Candle[]): Candle[] {
  const groups = new Map<number, Candle[]>();
  for (const candle of candles) {
    if (!Number.isFinite(candle.time)) continue;
    const key = forexDayOpenSec(candle.time);
    const group = groups.get(key);
    if (group) group.push(candle);
    else groups.set(key, [candle]);
  }
  const days = [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([time, group]) => fold(time, group.slice().sort((a, b) => a.time - b.time)));

  const merged: Candle[] = [];
  for (let i = 0; i < days.length; i++) {
    const day = days[i];
    if (day.high <= day.low) continue;
    if (!isClosedWeekendForexDay(day.time)) {
      merged.push(day);
      continue;
    }
    const next = days[i + 1];
    if (!next || isClosedWeekendForexDay(next.time)) continue;
    days[i + 1] = {
      time: next.time,
      open: day.open,
      high: Math.max(day.high, next.high),
      low: Math.min(day.low, next.low),
      close: next.close,
      volume: day.volume == null && next.volume == null ? null : (day.volume ?? 0) + (next.volume ?? 0),
    };
  }
  return merged;
}

/** Wilder ATR (RMA of true range), matching ta.atr. */
export function wilderAtr(candles: Candle[], length: number): Series {
  const out: Series = Array(candles.length).fill(null);
  if (!Number.isInteger(length) || length < 1 || candles.length < length) return out;
  const tr = candles.map((candle, i) => {
    if (i === 0) return candle.high - candle.low;
    const prev = candles[i - 1].close;
    return Math.max(candle.high - candle.low, Math.abs(candle.high - prev), Math.abs(candle.low - prev));
  });
  let seed = 0;
  for (let i = 0; i < length; i++) seed += tr[i];
  let prev = seed / length;
  out[length - 1] = prev;
  for (let i = length; i < candles.length; i++) {
    prev = (prev * (length - 1) + tr[i]) / length;
    out[i] = prev;
  }
  return out;
}

/**
 * ATR(length) on forex daily candles, aligned to `candles`.
 * Each chart bar receives the ATR of the last *completed* daily candle, so a
 * still-forming day never leaks into the value (no lookahead).
 * Weekly and coarser charts cannot rebuild daily bars, so the series is null.
 */
export function completedDailyAtr(candles: Candle[], length: number): Series {
  const out: Series = Array(candles.length).fill(null);
  const len = Math.trunc(Number(length));
  if (!candles.length || !Number.isInteger(len) || len < 1) return out;
  if (medianStepSec(candles) >= 2.5 * DAY_SEC) return out;

  const days = forexDailyCandles(candles);
  const atr = wilderAtr(days, len);
  const atrByOpen = new Map<number, number>();
  for (let i = 0; i < days.length; i++) {
    const value = atr[i];
    if (value != null) atrByOpen.set(days[i].time, value);
  }

  for (let i = 0; i < candles.length; i++) {
    const dayOpen = forexDayOpenSec(candles[i].time);
    let chosen: number | null = null;
    for (let d = days.length - 1; d >= 0; d--) {
      if (days[d].time < dayOpen) {
        chosen = atrByOpen.get(days[d].time) ?? null;
        break;
      }
    }
    out[i] = chosen;
  }
  return out;
}
