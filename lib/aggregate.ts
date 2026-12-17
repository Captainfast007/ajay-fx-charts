import { forexDayBucketOpen, forexWeekBucketOpen } from "@/lib/fxCalendar";
import { epochSeconds, type Interval } from "@/lib/intervals";
import type { Alignment, Candle } from "@/lib/types";

export function aggregateCandles(
  candles: Candle[],
  interval: Interval,
): { candles: Candle[]; alignment: Alignment } {
  const sorted = candles
    .filter(
      (c) =>
        Number.isFinite(c.time) &&
        Number.isFinite(c.open) &&
        Number.isFinite(c.high) &&
        Number.isFinite(c.low) &&
        Number.isFinite(c.close),
    )
    .sort((a, b) => a.time - b.time);

  if (interval.unit === "day") {
    return { candles: bucket(sorted, (t) => forexDayBucketOpen(t, interval.count)), alignment: "forex-day" };
  }
  if (interval.unit === "week") {
    return { candles: bucket(sorted, (t) => forexWeekBucketOpen(t, interval.count)), alignment: "forex-week" };
  }
  const seconds = epochSeconds(interval);
  if (seconds == null || seconds <= 0) return { candles: [], alignment: "utc-epoch" };
  return {
    candles: bucket(sorted, (t) => Math.floor(t / seconds) * seconds),
    alignment: "utc-epoch",
  };
}

function bucket(sorted: Candle[], openOf: (unixSec: number) => number): Candle[] {
  const groups = new Map<number, Candle[]>();
  for (const candle of sorted) {
    const key = openOf(candle.time);
    const group = groups.get(key);
    if (group) group.push(candle);
    else groups.set(key, [candle]);
  }
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([time, group]) => fold(time, group));
}

export function fold(time: number, group: Candle[]): Candle {
  let high = -Infinity;
  let low = Infinity;
  let volume: number | null = null;
  let sawVolume = false;
  for (const candle of group) {
    if (candle.high > high) high = candle.high;
    if (candle.low < low) low = candle.low;
    if (candle.volume != null) {
      sawVolume = true;
      volume = (volume ?? 0) + candle.volume;
    }
  }
  return {
    time,
    open: group[0].open,
    high,
    low,
    close: group[group.length - 1].close,
    volume: sawVolume ? volume : null,
  };
}
