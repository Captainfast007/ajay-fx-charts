import { describe, expect, it } from "vitest";
import { createSqliteStore } from "@/lib/db/sqlite";
import { distanceToSegment, hitTestDrawings, hitsAlertLine, interpolateTimeX, magnetPrice, nearestAlertLine, rayEnd, timeAtX } from "@/lib/drawings/geometry";
import { chartPanLocked, pickChartTarget, shouldLockChart } from "@/components/drawings/interaction";
import { fibPrice, parseDrawingBody, type Drawing } from "@/lib/drawings/model";
import type { Candle } from "@/lib/types";

function drawing(partial: Partial<Drawing> & Pick<Drawing, "kind" | "points">): Drawing {
  return {
    id: 1,
    symbol: "EURUSD",
    color: "#e2b657",
    lineWidth: 2,
    fillOpacity: 0.2,
    text: "Supply",
    ...partial,
  };
}

describe("drawing geometry", () => {
  it("places fibonacci levels from the first point toward the second", () => {
    expect(fibPrice(1.1, 1.0, 0)).toBeCloseTo(1.1);
    expect(fibPrice(1.1, 1.0, 0.5)).toBeCloseTo(1.05);
    expect(fibPrice(1.1, 1.0, 0.618)).toBeCloseTo(1.1 + (1.0 - 1.1) * 0.618);
    expect(fibPrice(1.1, 1.0, 1)).toBeCloseTo(1.0);
  });

  it("extends a ray to the pane edge and measures distance to a segment", () => {
    expect(rayEnd(0, 0, 10, 0, 100, 50)).toEqual({ x: 100, y: 0 });
    expect(distanceToSegment(5, 0, 0, 0, 10, 0)).toBe(0);
    expect(distanceToSegment(5, 4, 0, 0, 10, 0)).toBeCloseTo(4);
  });

  it("hits a horizontal line, a rectangle, and a fib level in price-time space", () => {
    const project = (point: { time: number; price: number }) => ({ x: point.time, y: point.price });
    const hline = drawing({ id: 1, kind: "hline", points: [{ time: 10, price: 50 }] });
    expect(hitTestDrawings([hline], project, 80, 50, 200, 100)?.handle).toBe("body");
    expect(hitTestDrawings([hline], project, 80, 80, 200, 100)).toBeNull();
    const rect = drawing({
      id: 2,
      kind: "rect",
      points: [
        { time: 10, price: 40 },
        { time: 40, price: 70 },
      ],
    });
    expect(hitTestDrawings([rect], project, 20, 50, 200, 100)?.id).toBe(2);
    const fib = drawing({
      id: 3,
      kind: "fib",
      points: [
        { time: 0, price: 0 },
        { time: 100, price: 100 },
      ],
    });
    expect(hitTestDrawings([fib], project, 40, 50, 200, 100)?.id).toBe(3);
  });

  it("keeps an anchor visible when its time falls between bars of another timeframe", () => {
    const hour = 3600;
    const bars4h = [8 * hour, 12 * hour, 16 * hour];
    const xOf = (time: number) => {
      const index = bars4h.indexOf(time);
      return index < 0 ? null : index * 100;
    };
    const at1015 = 10 * hour + 15 * 60;
    expect(interpolateTimeX(bars4h, at1015, xOf)).toBeCloseTo(100 * ((at1015 - bars4h[0]) / (bars4h[1] - bars4h[0])));
    expect(interpolateTimeX(bars4h, bars4h[1], xOf)).toBe(100);
    expect(interpolateTimeX(bars4h, 7 * hour, xOf)).toBeCloseTo(-25);
    expect(interpolateTimeX(bars4h, 18 * hour, xOf)).toBeCloseTo(250);
    expect(interpolateTimeX([], at1015, xOf)).toBeNull();

    const bars15m = Array.from({ length: 17 }, (_, index) => 8 * hour + index * 15 * 60);
    const x15 = (time: number) => {
      const index = bars15m.indexOf(time);
      return index < 0 ? null : index * 10;
    };
    expect(interpolateTimeX(bars15m, 12 * hour, x15)).toBe(16 * 10);

    const spaced = [0, 100, 200];
    const xSpaced = (time: number) => {
      const index = spaced.indexOf(time);
      return index < 0 ? null : 10 + index * 10;
    };
    expect(timeAtX(spaced, 40, xSpaced)).toBeCloseTo(300);
    expect(timeAtX(spaced, 0, xSpaced)).toBeCloseTo(-100);
    expect(timeAtX(spaced, 15, xSpaced)).toBeCloseTo(50);
    expect(interpolateTimeX(spaced, timeAtX(spaced, 40, xSpaced) ?? 0, xSpaced)).toBeCloseTo(40);
  });

  it("locks chart panning while a tool is active or a drawing is selected", () => {
    expect(chartPanLocked("cursor", null)).toBe(false);
    expect(chartPanLocked("cursor", 4)).toBe(true);
    expect(chartPanLocked("trend", null)).toBe(true);
    expect(chartPanLocked("hline", null)).toBe(true);
    expect(chartPanLocked("fib", 1)).toBe(true);
  });

  it("locks the chart on the first press of an unselected drawing, handle, or flag", () => {
    expect(shouldLockChart({ tool: "cursor", selectedId: null, hit: false, gesture: false })).toBe(false);
    expect(shouldLockChart({ tool: "cursor", selectedId: null, hit: true, gesture: false })).toBe(true);
    expect(shouldLockChart({ tool: "cursor", selectedId: null, hit: false, gesture: true })).toBe(true);
    expect(shouldLockChart({ tool: "cursor", selectedId: 4, hit: false, gesture: false })).toBe(true);
    expect(shouldLockChart({ tool: "ray", selectedId: null, hit: false, gesture: false })).toBe(true);
  });

  it("prefers a price-scale flag over the line behind it, and a drawing in the pane otherwise", () => {
    const body = { id: 7, handle: "body" as const };
    expect(pickChartTarget({ drawing: body, flagId: 3, onPriceScale: true })).toEqual({ kind: "flag", id: 3 });
    expect(pickChartTarget({ drawing: body, flagId: 3, onPriceScale: false })).toEqual({ kind: "drawing", id: 7, handle: "body" });
    expect(pickChartTarget({ drawing: { id: 7, handle: 1 }, flagId: null, onPriceScale: true })).toEqual({
      kind: "drawing",
      id: 7,
      handle: 1,
    });
    expect(pickChartTarget({ drawing: null, flagId: null, onPriceScale: false })).toBeNull();
  });

  it("hits a trend handle, a text label, and a price flag without grabbing empty space", () => {
    const project = (point: { time: number; price: number }) => ({ x: point.time, y: point.price });
    const trend = drawing({
      id: 4,
      kind: "trend",
      points: [
        { time: 0, price: 0 },
        { time: 100, price: 0 },
      ],
    });
    expect(hitTestDrawings([trend], project, 2, 1, 200, 100)?.handle).toBe(0);
    expect(hitTestDrawings([trend], project, 50, 0, 200, 100)?.handle).toBe("body");
    const text = drawing({ id: 5, kind: "text", text: "AB", points: [{ time: 10, price: 40 }] });
    expect(hitTestDrawings([text], project, 30, 32, 200, 100)?.handle).toBe("body");
    expect(hitTestDrawings([text], project, 70, 32, 200, 100)).toBeNull();

    expect(hitsAlertLine(40, 100, 100, 200, 60, 8, 12)).toBe(true);
    expect(hitsAlertLine(40, 112, 100, 200, 60, 8, 12)).toBe(false);
    expect(hitsAlertLine(220, 112, 100, 200, 60, 8, 12)).toBe(true);
    expect(hitsAlertLine(220, 130, 100, 200, 60, 8, 12)).toBe(false);
    expect(nearestAlertLine([{ id: 1, y: 100 }, { id: 2, y: 140 }], 220, 112, 200, 60, 8, 12)).toBe(1);
  });

  it("snaps to the nearest OHLC within the pixel threshold", () => {
    const candle: Candle = { time: 10, open: 1, high: 4, low: 0.5, close: 2, volume: null };
    const priceToY = (price: number) => price * 10;
    expect(magnetPrice([candle], 10, 1.2, 11, priceToY, 12)).toBe(1);
    expect(magnetPrice([candle], 10, 9, 90, priceToY, 8)).toBe(9);
  });

  it("rejects a bad drawing and stores a valid one per symbol", async () => {
    expect(parseDrawingBody({ symbol: "EURUSD", kind: "hline", points: [{ time: 1, price: 1.2 }], color: "red" })).toEqual({
      error: "Colour must be a #rrggbb hex.",
    });
    const store = createSqliteStore(":memory:");
    const saved = await store.createDrawing({
      symbol: "EURUSD",
      kind: "rect",
      points: [
        { time: 10, price: 1.1 },
        { time: 20, price: 1.2 },
      ],
      color: "#7aa2ff",
      lineWidth: 2,
      fillOpacity: 0.2,
      text: "",
    });
    expect(saved.id).toBeGreaterThan(0);
    expect((await store.listDrawings("EURUSD"))[0]?.kind).toBe("rect");
    expect(await store.deleteDrawingsForSymbol("EURUSD")).toBe(1);
    expect(await store.listDrawings("EURUSD")).toEqual([]);
  });
});
