import { describe, expect, it } from "vitest";
import { aggregateCandles } from "@/lib/aggregate";
import { completedDailyAtr, forexDailyCandles, wilderAtr } from "@/lib/indicators/dailyAtr";
import { compilePine, PINE_TEMPLATES } from "@/lib/indicators/pineCompiler";
import { runCustomIndicator } from "@/lib/indicators/custom";
import type { Candle } from "@/lib/types";

function bar(time: number, open: number, high: number, low: number, close: number): Candle {
  return { time, open, high, low, close, volume: null };
}

/** 4H bars for `sessions` real forex days (Sun–Thu 17:00 New York opens), starting 2026-11-01. */
function fourHourSessions(sessions: number): Candle[] {
  const start = Date.parse("2026-11-01T22:00:00Z") / 1000; // Sunday 17:00 New York, EST
  const out: Candle[] = [];
  let made = 0;
  for (let d = 0; made < sessions; d++) {
    const dayOpen = start + d * 86_400;
    const weekday = new Date((dayOpen - 5 * 3600) * 1000).getUTCDay(); // 17:00 EST
    // Friday 17:00 and Saturday 17:00 New York are the closed weekend.
    if (weekday === 5 || weekday === 6) continue;
    for (let h = 0; h < 6; h++) {
      const t = dayOpen + h * 4 * 3600;
      const base = 1.1 + made * 0.002 + h * 0.0003;
      const span = 0.003 + made * 0.0004;
      out.push(bar(t, base, base + span, base - span, base + 0.001));
    }
    made++;
  }
  return out;
}

describe("daily ATR for the body highlighter", () => {
  it("builds forex-day candles and drops a flat Saturday stub", () => {
    const fridayClose = Date.parse("2026-12-18T21:00:00Z") / 1000; // Friday 16:00 New York
    const saturdayStub = Date.parse("2026-12-18T22:00:00Z") / 1000; // Friday 17:00 New York
    const sundayOpen = Date.parse("2026-12-20T22:00:00Z") / 1000; // Sunday 17:00 New York
    const days = forexDailyCandles([
      bar(fridayClose, 1.07, 1.072, 1.068, 1.069),
      bar(saturdayStub, 1.069, 1.069, 1.069, 1.069),
      bar(sundayOpen, 1.069, 1.071, 1.068, 1.07),
    ]);
    expect(days.map((d) => new Date(d.time * 1000).toISOString())).toEqual([
      "2026-12-17T22:00:00.000Z",
      "2026-12-20T22:00:00.000Z",
    ]);
    expect(days.some((d) => d.high === d.low)).toBe(false);
    expect(days.every((d) => d.high > d.low)).toBe(true);
  });

  it("uses the last completed daily ATR and ignores the forming day", () => {
    const candles = fourHourSessions(20);
    const days = forexDailyCandles(candles);
    const atr = wilderAtr(days, 14);
    const series = completedDailyAtr(candles, 14);
    // First 4H bar of day index 15 must use day 14's ATR, not day 15's.
    const firstOfDay15 = 15 * 6;
    expect(series[firstOfDay15]).toBeCloseTo(atr[14]!, 12);
    expect(Math.abs(series[firstOfDay15]! - atr[15]!)).toBeGreaterThan(1e-6);
    // Every bar on that day shares the same completed ATR.
    for (let i = firstOfDay15; i < firstOfDay15 + 6; i++) expect(series[i]).toBeCloseTo(atr[14]!, 12);
    // Before 14 completed days, ATR is unavailable.
    expect(series[0]).toBeNull();
  });

  it("matches forex-day aggregation of the same bars, aside from the closed weekend stub", () => {
    const candles = fourHourSessions(18);
    const daily = aggregateCandles(candles, { count: 1, unit: "day" }).candles.filter((d) => d.high > d.low);
    expect(forexDailyCandles(candles)).toEqual(daily);
  });

  it("merges a Sunday-open 4H fragment into the next session and drops a flat weekend stub", () => {
    const friday = Date.parse("2026-12-17T22:00:00Z") / 1000; // Thursday 17:00 New York
    const saturday = Date.parse("2026-12-18T22:00:00Z") / 1000; // Friday 17:00 New York
    const monday = Date.parse("2026-12-20T22:00:00Z") / 1000; // Sunday 17:00 New York
    const sundayOpenBar = Date.parse("2026-12-20T21:00:00Z") / 1000; // Sunday 16:00 New York
    const days = forexDailyCandles([
      bar(friday, 1.07, 1.074, 1.068, 1.071),
      bar(saturday, 1.071, 1.071, 1.071, 1.071),
      bar(sundayOpenBar, 1.071, 1.076, 1.069, 1.074),
      bar(monday, 1.074, 1.078, 1.073, 1.077),
    ]);
    expect(days.map((d) => d.time)).toEqual([friday, monday]);
    expect(days[1]).toMatchObject({ open: 1.071, high: 1.078, low: 1.069, close: 1.077 });
  });
});

describe("Candle Body % + 14D ATR highlighter", () => {
  const template = PINE_TEMPLATES.find((t) => t.id === "candle-body-14d-atr")!;

  it("compiles and keeps the original range colours plus the white override inputs", () => {
    const compiled = compilePine(template.source);
    expect(compiled.ok, JSON.stringify(compiled)).toBe(true);
    if (!compiled.ok) return;
    expect(compiled.name).toBe("Candle Body % + 14D ATR Highlighter");
    expect(compiled.inputs.find((i) => i.key === "whiteBodyMin")?.default).toBe(67);
    expect(compiled.inputs.find((i) => i.key === "whiteAtrMult")?.default).toBe(1);
    expect(compiled.inputs.find((i) => i.key === "color1_up")?.default).toBe("#4caf50");
    const candles = fourHourSessions(20);
    const run = runCustomIndicator(
      compiled.code,
      candles,
      Object.fromEntries(compiled.inputs.map((input) => [input.key, input.default])),
    );
    expect(run.ok, JSON.stringify(run)).toBe(true);
    if (!run.ok) return;
    const colors = run.output.barColors ?? [];
    const atr = completedDailyAtr(candles, 14);
    candles.forEach((candle, i) => {
      const body = Math.abs(candle.close - candle.open);
      const range = candle.high - candle.low;
      const pct = range > 0 ? (body / range) * 100 : 0;
      const white = pct >= 67 && atr[i] != null && body > 1 * atr[i]!;
      if (white) expect(colors[i]).toBe("#ffffff");
      else if (pct >= 70) expect(colors[i]).toBe(candle.close >= candle.open ? "#008080" : "#9c27b0");
    });
  });

  it("does not paint white when only one of the two filters passes", () => {
    const compiled = compilePine(template.source);
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;
    const candles = fourHourSessions(20);
    // Force the last bar: large body vs range, but tiny absolute body vs daily ATR.
    const last = candles[candles.length - 1];
    candles[candles.length - 1] = { ...last, open: 1.2, high: 1.2002, low: 1.2, close: 1.2002 };
    const run = runCustomIndicator(
      compiled.code,
      candles,
      Object.fromEntries(compiled.inputs.map((input) => [input.key, input.default])),
    );
    expect(run.ok).toBe(true);
    if (!run.ok) return;
    expect(run.output.barColors?.[candles.length - 1]).not.toBe("#ffffff");
  });

  it("still rejects request.security of close", () => {
    const result = compilePine('//@version=5\nindicator("x")\nx = request.security("A", "D", close)');
    expect(result.ok).toBe(false);
  });

  it("lets a later barcolor override an earlier one, matching stacked Pine barcolor calls", () => {
    const compiled = compilePine(`//@version=5
indicator("x", overlay=true)
barcolor(color.green)
barcolor(close > open ? color.white : na)`);
    expect(compiled.ok, JSON.stringify(compiled)).toBe(true);
    if (!compiled.ok) return;
    const candles = [bar(1, 1, 2, 0.5, 1.5), bar(2, 1.5, 2, 0.5, 1.2)];
    const run = runCustomIndicator(compiled.code, candles, {});
    expect(run.ok).toBe(true);
    if (!run.ok) return;
    expect(run.output.barColors).toEqual(["#ffffff", "#4caf50"]);
  });
});
