/**
 * Forex day and week boundaries.
 *
 * The spot FX day opens at 17:00 America/New_York and closes at 17:00 the next
 * New York day. The trading week opens Sunday 17:00 New York and closes Friday
 * 17:00 New York. 17:00 New York is 22:00 UTC while the US is on standard time
 * and 21:00 UTC while it is on daylight time, so a forex day is 23 or 25 hours
 * across a DST change. Buckets are therefore counted in the New York civil
 * calendar, not by dividing unix time by 86400.
 *
 * A daily bar's timestamp is the open (17:00 New York). The chart displays that
 * instant in IST, which is 03:30 IST during US standard time and 02:30 IST
 * during US daylight time.
 */

const NY = "America/New_York";

const nyFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: NY,
  hourCycle: "h23",
  weekday: "short",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export type Civil = { y: number; m: number; d: number };

type NyParts = Civil & {
  hour: number;
  minute: number;
  second: number;
  weekday: number;
};

export function nyParts(instant: Date): NyParts {
  const bag: Record<string, string> = {};
  for (const part of nyFormatter.formatToParts(instant)) bag[part.type] = part.value;
  let y = Number(bag.year);
  let m = Number(bag.month);
  let d = Number(bag.day);
  let hour = Number(bag.hour);
  if (hour === 24) {
    hour = 0;
    const next = civilAdd({ y, m, d }, 1);
    y = next.y;
    m = next.m;
    d = next.d;
  }
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(bag.weekday);
  return {
    y,
    m,
    d,
    hour,
    minute: Number(bag.minute),
    second: Number(bag.second),
    weekday,
  };
}

/** Convert a New York civil time to a UTC instant. 17:00 never falls in the DST overlap. */
export function nyTimeToUtc(y: number, m: number, d: number, hour: number, minute: number): Date {
  const guess = Date.UTC(y, m - 1, d, hour, minute, 0);
  const offsetAt = (ms: number) => {
    const p = nyParts(new Date(ms));
    return Date.UTC(p.y, p.m - 1, p.d, p.hour, p.minute, p.second) - ms;
  };
  const first = offsetAt(guess);
  let utc = guess - first;
  const second = offsetAt(utc);
  if (second !== first) utc = guess - second;
  return new Date(utc);
}

export function civilAdd(date: Civil, days: number): Civil {
  const dt = new Date(Date.UTC(date.y, date.m - 1, date.d + days));
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

/** Days since 1970-01-01 in the proleptic Gregorian calendar. */
export function civilIndex(date: Civil): number {
  return Math.round((Date.UTC(date.y, date.m - 1, date.d) - Date.UTC(1970, 0, 1)) / 86_400_000);
}

export function civilFromIndex(index: number): Civil {
  const dt = new Date(Date.UTC(1970, 0, 1 + index));
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

/** Open of the forex day that contains `instant` (17:00 America/New_York). */
export function forexDayOpen(instant: Date): Date {
  const p = nyParts(instant);
  const date = p.hour < 17 ? civilAdd(p, -1) : p;
  return nyTimeToUtc(date.y, date.m, date.d, 17, 0);
}

/** Most recent Sunday 17:00 America/New_York at or before `instant`. */
export function forexWeekOpen(instant: Date): Date {
  const p = nyParts(instant);
  const sunday = civilAdd(p, -p.weekday);
  let open = nyTimeToUtc(sunday.y, sunday.m, sunday.d, 17, 0);
  if (open.getTime() > instant.getTime()) {
    const prev = civilAdd(sunday, -7);
    open = nyTimeToUtc(prev.y, prev.m, prev.d, 17, 0);
  }
  return open;
}

const EPOCH_SUNDAY_INDEX = civilIndex({ y: 1970, m: 1, d: 4 });

/** Open of the N-day bucket containing `unixSec`, aligned to the civil epoch. */
export function forexDayBucketOpen(unixSec: number, days: number): number {
  const open = forexDayOpen(new Date(unixSec * 1000));
  const index = civilIndex(nyParts(open));
  const bucket = Math.floor(index / days) * days;
  const date = civilFromIndex(bucket);
  return Math.floor(nyTimeToUtc(date.y, date.m, date.d, 17, 0).getTime() / 1000);
}

/** Open of the N-week bucket containing `unixSec`, aligned to the Sunday epoch. */
export function forexWeekBucketOpen(unixSec: number, weeks: number): number {
  const open = forexWeekOpen(new Date(unixSec * 1000));
  const index = civilIndex(nyParts(open));
  const weekIndex = Math.round((index - EPOCH_SUNDAY_INDEX) / 7);
  const bucket = Math.floor(weekIndex / weeks) * weeks;
  const sunday = civilFromIndex(EPOCH_SUNDAY_INDEX + bucket * 7);
  return Math.floor(nyTimeToUtc(sunday.y, sunday.m, sunday.d, 17, 0).getTime() / 1000);
}
