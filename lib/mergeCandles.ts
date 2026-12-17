import type { Candle } from "@/lib/types";

/** Merge candle arrays by open time. Later arguments win on the same timestamp. */
export function mergeCandles(...groups: Candle[][]): Candle[] {
  const byTime = new Map<number, Candle>();
  for (const group of groups) {
    for (const candle of group) byTime.set(candle.time, candle);
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}
