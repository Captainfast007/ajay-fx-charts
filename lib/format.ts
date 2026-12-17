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
