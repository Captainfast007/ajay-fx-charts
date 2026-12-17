import { describe, expect, it } from "vitest";
import { createSqliteStore } from "@/lib/db/sqlite";
import { distanceToSegment, hitTestDrawings, magnetPrice, rayEnd } from "@/lib/drawings/geometry";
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
