export type IntervalUnit = "minute" | "hour" | "day" | "week";

export type Interval = {
  count: number;
  unit: IntervalUnit;
};

const UNIT_RE =
  /^(\d+)\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|w|wk|wks|week|weeks)$/i;

export function parseInterval(input: string): Interval | null {
  const match = input.trim().match(UNIT_RE);
  if (!match) return null;
  const count = Number(match[1]);
  const unit = unitOf(match[2]);
  if (!unit || !Number.isInteger(count) || count < 1) return null;
  return normalizeInterval({ count, unit });
}

export function normalizeInterval(interval: Interval): Interval | null {
  let { count, unit } = interval;
  if (!Number.isInteger(count) || count < 1) return null;
  if (unit === "minute" && count % 60 === 0) {
    count = count / 60;
    unit = "hour";
  }
  if (unit === "minute" && (count < 1 || count > 1440)) return null;
  if (unit === "hour" && (count < 1 || count > 168)) return null;
  if (unit === "day" && (count < 1 || count > 365)) return null;
  if (unit === "week" && (count < 1 || count > 52)) return null;
  return { count, unit };
}

export function formatInterval(interval: Interval): string {
  if (interval.unit === "minute") return `${interval.count}m`;
  if (interval.unit === "hour") return `${interval.count}h`;
  if (interval.unit === "day") return `${interval.count}D`;
  return `${interval.count}W`;
}

export function intervalKey(interval: Interval): string {
  return `${interval.count}:${interval.unit}`;
}

export function sameInterval(a: Interval, b: Interval): boolean {
  return a.count === b.count && a.unit === b.unit;
}

/** Duration in seconds for epoch-aligned units. Null for forex day/week. */
export function epochSeconds(interval: Interval): number | null {
  if (interval.unit === "minute") return interval.count * 60;
  if (interval.unit === "hour") return interval.count * 3600;
  return null;
}

function unitOf(raw: string): IntervalUnit | null {
  const u = raw.toLowerCase();
  if (u === "m" || u.startsWith("min")) return "minute";
  if (u === "h" || u.startsWith("hr") || u.startsWith("hour")) return "hour";
  if (u === "d" || u.startsWith("day")) return "day";
  if (u === "w" || u.startsWith("wk") || u.startsWith("week")) return "week";
  return null;
}

export type Resolution = {
  baseSec: number;
  aggregate: boolean;
  alignment: "utc-epoch" | "forex-day" | "forex-week";
};

/**
 * Pick the provider bar size used to build `interval`.
 * Day and week charts are always aggregated from hourly (or finer) bars so the
 * bucket can follow the New York forex day. That is intentional even when the
 * vendor offers a 1day series, because those daily bars are UTC-midnight.
 */
export function resolutionPlan(interval: Interval, nativeMinutes: number[]): Resolution | null {
  if (interval.unit === "day" || interval.unit === "week") {
    const baseMin = nativeMinutes.includes(60) ? 60 : chooseIntradayBase(60, nativeMinutes);
    if (baseMin == null) return null;
    return {
      baseSec: baseMin * 60,
      aggregate: true,
      alignment: interval.unit === "day" ? "forex-day" : "forex-week",
    };
  }
  const targetMin = interval.unit === "hour" ? interval.count * 60 : interval.count;
  if (nativeMinutes.includes(targetMin)) {
    return { baseSec: targetMin * 60, aggregate: false, alignment: "utc-epoch" };
  }
  const baseMin = chooseIntradayBase(targetMin, nativeMinutes);
  if (baseMin == null) return null;
  return { baseSec: baseMin * 60, aggregate: true, alignment: "utc-epoch" };
}

function chooseIntradayBase(targetMin: number, nativeMinutes: number[]): number | null {
  const divisors = nativeMinutes.filter((n) => n < targetMin && targetMin % n === 0);
  if (!divisors.length) return null;
  // Hour-based targets stay on hour boundaries so a 90-minute bar cannot straddle them.
  if (targetMin % 60 === 0) {
    const hourly = divisors.filter((n) => n <= 60 || n % 60 === 0);
    if (hourly.length) return Math.max(...hourly);
  }
  return Math.max(...divisors);
}
