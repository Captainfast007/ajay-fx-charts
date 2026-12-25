const IST = "Asia/Kolkata";

const dateTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const tickYear = new Intl.DateTimeFormat("en-GB", { timeZone: IST, year: "numeric" });
const tickMonth = new Intl.DateTimeFormat("en-GB", { timeZone: IST, month: "short" });
const tickDay = new Intl.DateTimeFormat("en-GB", { timeZone: IST, day: "numeric", month: "short" });
const tickTime = new Intl.DateTimeFormat("en-GB", { timeZone: IST, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST,
  weekday: "short",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export function formatIst(unixSec: number): string {
  return `${dateTime.format(new Date(unixSec * 1000))} IST`;
}

/** Compact TradingView-style IST tick labels so time-axis ticks never collide on mobile. */
export function formatIstTick(unixSec: number, tickMarkType: number): string {
  const date = new Date(unixSec * 1000);
  if (tickMarkType === 0) return tickYear.format(date);
  if (tickMarkType === 1) return tickMonth.format(date);
  if (tickMarkType === 2) return tickDay.format(date);
  return tickTime.format(date);
}

export function formatIstClock(date = new Date()): string {
  return `${clock.format(date)} IST`;
}

export function formatPercent(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

export function changePercent(price: number, previous: number | null): number | null {
  if (previous == null || previous === 0) return null;
  return ((price - previous) / previous) * 100;
}
