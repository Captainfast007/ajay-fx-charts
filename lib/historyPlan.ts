import type { Interval } from "@/lib/intervals";

export type HistoryPlan = {
  /** Exclusive end, unix seconds. */
  end: number;
  /** Inclusive start the base fetch should cover, unix seconds. */
  start: number;
  /** Maximum aggregated bars to return. */
  limit: number;
  maxPages: number;
};

const DAY = 86_400;
const YEAR = 365 * DAY;

/**
 * Daily charts open on about two years of forex days. Other timeframes open on
 * a few hundred bars. `before` requests the previous page only.
 */
export function planHistory(
  interval: Interval,
  args: { before?: number; now?: number; limit?: number },
): HistoryPlan {
  const now = args.now ?? Math.floor(Date.now() / 1000);
  const end = args.before ?? now + 60;
  const lazy = args.before != null;
  if (args.limit && args.limit > 0) {
    const limit = Math.min(Math.floor(args.limit), 2000);
    return { end, start: end - spanForBars(interval, limit), limit, maxPages: lazy ? 4 : 5 };
  }
  if (!lazy && interval.unit === "day") {
    const span = 2 * YEAR;
    const limit = Math.min(2000, Math.ceil(span / DAY / interval.count) + 8);
    return { end, start: end - span, limit, maxPages: 5 };
  }
  if (!lazy && interval.unit === "week") {
    const span = 8 * YEAR;
    const limit = Math.min(2000, Math.ceil(span / (7 * DAY) / interval.count) + 4);
    return { end, start: end - span, limit, maxPages: 5 };
  }
  const limit = defaultBars(interval);
  return { end, start: end - spanForBars(interval, limit), limit, maxPages: lazy ? 4 : 4 };
}

export function defaultBars(interval: Interval): number {
  if (interval.unit === "minute") return interval.count <= 5 ? 500 : 400;
  if (interval.unit === "hour") return 400;
  if (interval.unit === "day") return 300;
  return 200;
}

/** Extra base history pulled in so the oldest returned bucket is complete. */
export function bucketPaddingSec(interval: Interval): number {
  if (interval.unit === "minute") return interval.count * 60;
  if (interval.unit === "hour") return interval.count * 3600;
  if (interval.unit === "day") return interval.count * 36 * 3600;
  return interval.count * 8 * DAY;
}

function spanForBars(interval: Interval, bars: number): number {
  if (interval.unit === "minute") {
    const minutes = bars * interval.count;
    const stretch = minutes > 24 * 60 ? 1.45 : 1;
    return Math.ceil(minutes * 60 * stretch);
  }
  if (interval.unit === "hour") return Math.ceil(bars * interval.count * 3600 * 1.45);
  if (interval.unit === "day") return Math.ceil(bars * interval.count * DAY * 1.45);
  return Math.ceil(bars * interval.count * 7 * DAY);
}
