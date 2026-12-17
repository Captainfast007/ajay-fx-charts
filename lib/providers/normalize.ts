import type { Candle } from "@/lib/types";

/** Floor mis-stamped in-progress bars onto their open and merge duplicates. */
export function normalizeBars(raw: Candle[], intervalSec: number): Candle[] {
  const sorted = raw
    .filter(
      (c) =>
        Number.isFinite(c.time) &&
        Number.isFinite(c.open) &&
        Number.isFinite(c.high) &&
        Number.isFinite(c.low) &&
        Number.isFinite(c.close),
    )
    .sort((a, b) => a.time - b.time);
  const out: Candle[] = [];
  for (const candle of sorted) {
    const time = Math.floor(candle.time / intervalSec) * intervalSec;
    const prev = out[out.length - 1];
    if (prev && prev.time === time) {
      prev.high = Math.max(prev.high, candle.high);
      prev.low = Math.min(prev.low, candle.low);
      prev.close = candle.close;
      prev.volume = addVolume(prev.volume, candle.volume);
    } else {
      out.push({ ...candle, time, volume: candle.volume && candle.volume > 0 ? candle.volume : null });
    }
  }
  return out;
}

function addVolume(a: number | null, b: number | null): number | null {
  if ((a == null || a === 0) && (b == null || b === 0)) return null;
  return (a ?? 0) + (b ?? 0);
}
