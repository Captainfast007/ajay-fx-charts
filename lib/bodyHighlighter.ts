import { DEFAULT_BODY_RANGES, type BodyRange } from "@/lib/types";

export type Ohlc = { open: number; high: number; low: number; close: number };

/** bodySize / candleSize as a percent. A zero-height candle is 0, matching Pine. */
export function bodyRatioPercent(candle: Ohlc): number {
  const bodySize = Math.abs(candle.close - candle.open);
  const candleSize = candle.high - candle.low;
  return candleSize > 0 ? (bodySize / candleSize) * 100 : 0;
}

/**
 * Color for one bar. Ranges are applied in order, so a later range wins when
 * the percent sits in more than one. Null means the candle keeps the default colors.
 */
export function bodyBarColor(candle: Ohlc, ranges: readonly BodyRange[] = DEFAULT_BODY_RANGES): string | null {
  const pct = bodyRatioPercent(candle);
  const isUp = candle.close >= candle.open;
  let color: string | null = null;
  for (const range of ranges) {
    if (pct >= range.min && pct <= range.max) color = isUp ? range.up : range.down;
  }
  return color;
}
