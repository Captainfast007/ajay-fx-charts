import { describe, expect, it } from "vitest";
import type { Candle } from "../lib/types";
import type { CustomIndicator, CustomOutput } from "../lib/indicators/types";
import {
  activeIndicators,
  buildMarkers,
  buildOverlayLayer,
  candlesSignature,
  itemsSignature,
  lowerBound,
  mergeBarColors,
  paneOf,
  subPaneKeys,
  toHistogramData,
  toLineData,
  type RenderItem,
} from "../lib/indicators/customMapping";

function indicator(id: number, patch: Partial<CustomIndicator> = {}): CustomIndicator {
  return { id, name: `I${id}`, overlay: true, pineSource: null, code: "return {};", inputs: [], values: {}, enabled: true, createdAt: "", updatedAt: "", ...patch };
}
function item(key: string, output: CustomOutput, times = [10, 20, 30, 40], patch: Partial<CustomIndicator> = {}): RenderItem {
  return { key, indicator: indicator(Number(key) || 0, patch), output, times };
}
const candle = (time: number, close = 1): Candle => ({ time, open: 1, high: 2, low: 0.5, close, volume: null });

describe("activeIndicators", () => {
  it("keeps only enabled saved indicators and puts the preview last", () => {
    const list = activeIndicators([indicator(1), indicator(2, { enabled: false }), indicator(3)], indicator(0, { enabled: false }));
    expect(list.map((i) => i.key)).toEqual(["1", "3", "preview"]);
  });
  it("lets the preview replace a saved indicator with the same id", () => {
    const list = activeIndicators([indicator(1), indicator(2)], indicator(2, { code: "x" }));
    expect(list.map((i) => i.key)).toEqual(["1", "preview"]);
  });
  it("is empty without props", () => {
    expect(activeIndicators(undefined, null)).toEqual([]);
  });
});

describe("signatures", () => {
  it("changes with code, values, overlay and the active set, not with the name", () => {
    const base = itemsSignature(activeIndicators([indicator(1)], null));
    expect(itemsSignature(activeIndicators([indicator(1, { name: "other" })], null))).toBe(base);
    expect(itemsSignature(activeIndicators([indicator(1, { code: "return 1;" })], null))).not.toBe(base);
    expect(itemsSignature(activeIndicators([indicator(1, { values: { n: 2 } })], null))).not.toBe(base);
    expect(itemsSignature(activeIndicators([indicator(1, { overlay: false })], null))).not.toBe(base);
    expect(itemsSignature(activeIndicators([indicator(1), indicator(2)], null))).not.toBe(base);
  });
  it("detects new bars, live updates and prepended history", () => {
    const a = [candle(1), candle(2)];
    expect(candlesSignature(a)).toBe(candlesSignature([candle(1), candle(2)]));
    expect(candlesSignature([...a, candle(3)])).not.toBe(candlesSignature(a));
    expect(candlesSignature([candle(1), candle(2, 5)])).not.toBe(candlesSignature(a));
    expect(candlesSignature([candle(0), ...a])).not.toBe(candlesSignature(a));
    expect(candlesSignature([])).toBe("0");
  });
});

describe("series data", () => {
  it("maps null and non-finite values to whitespace", () => {
    expect(toLineData([1, 2, 3], [5, null, Number.NaN])).toEqual([{ time: 1, value: 5 }, { time: 2 }, { time: 3 }]);
  });
  it("tolerates short value arrays", () => {
    expect(toLineData([1, 2], [5])).toEqual([{ time: 1, value: 5 }, { time: 2 }]);
  });
  it("keeps per-bar histogram colours", () => {
    expect(toHistogramData([1, 2, 3], [{ value: 1, color: "red" }, { value: null }, { value: 2 }])).toEqual([
      { time: 1, value: 1, color: "red" },
      { time: 2 },
      { time: 3, value: 2 },
    ]);
  });
  it("defaults the pane from overlay", () => {
    expect(paneOf(true, undefined)).toBe("main");
    expect(paneOf(false, undefined)).toBe("sub");
    expect(paneOf(true, "sub")).toBe("sub");
    expect(paneOf(false, "main")).toBe("main");
  });
});

describe("markers and bar colours", () => {
  it("merges markers by candle time, sorted, dropping bad indexes", () => {
    const a = item("1", { markers: [{ index: 3, position: "aboveBar", shape: "arrowDown", color: "red" }, { index: 99, position: "aboveBar", shape: "circle", color: "x" }] });
    const b = item("2", { markers: [{ index: 0, position: "belowBar", shape: "arrowUp", color: "green", text: "buy" }] });
    expect(buildMarkers([a, b]).map((m) => [m.time, m.shape])).toEqual([[10, "arrowUp"], [40, "arrowDown"]]);
  });
  it("lets the last indicator win a bar and returns null when nothing colours", () => {
    const a = item("1", { barColors: ["red", null, "red", null] });
    const b = item("2", { barColors: ["blue", null, null, null] });
    const map = mergeBarColors([a, b]);
    expect(map?.get(10)).toBe("blue");
    expect(map?.get(30)).toBe("red");
    expect(map?.has(20)).toBe(false);
    expect(mergeBarColors([item("3", { barColors: [null, null] })])).toBeNull();
    expect(mergeBarColors([item("4", {})])).toBeNull();
  });
});

describe("overlay layer", () => {
  const times = [10, 20, 30, 40];
  it("converts zone indexes to times, clamps and orders them", () => {
    const layer = buildOverlayLayer(times, { zones: [{ startIndex: 3, endIndex: -5, top: 2, bottom: 1, fillColor: "f", extendRight: true }, { startIndex: 0, endIndex: 1, top: Number.NaN, bottom: 1, fillColor: "f" }] });
    expect(layer?.zones).toHaveLength(1);
    expect(layer?.zones[0]).toMatchObject({ startTime: 10, endTime: 40, extendRight: true });
  });
  it("keeps bgColors only when something is coloured", () => {
    expect(buildOverlayLayer(times, { bgColors: [null, null, null, null] })).toBeNull();
    expect(buildOverlayLayer(times, { bgColors: [null, "r", null, null] })?.bg).toEqual([null, "r", null, null]);
  });
  it("resolves fills by line name and skips unknown names", () => {
    const lines = [
      { name: "up", color: "a", values: [3, 3, 3, 3] },
      { name: "lo", color: "b", values: [1, 1, null, 1] },
    ];
    const layer = buildOverlayLayer(times, { lines, fills: [{ lineA: "up", lineB: "lo", color: "c" }, { lineA: "up", lineB: "nope", color: "c" }] });
    expect(layer?.fills).toHaveLength(1);
    expect(layer?.fills[0].b).toEqual([1, 1, null, 1]);
  });
  it("returns null without candles or content", () => {
    expect(buildOverlayLayer([], { zones: [{ startIndex: 0, endIndex: 0, top: 1, bottom: 0, fillColor: "f" }] })).toBeNull();
    expect(buildOverlayLayer(times, {})).toBeNull();
  });
});

describe("helpers", () => {
  it("lowerBound finds the first time >= value", () => {
    expect(lowerBound([10, 20, 30], 5)).toBe(0);
    expect(lowerBound([10, 20, 30], 20)).toBe(1);
    expect(lowerBound([10, 20, 30], 25)).toBe(2);
    expect(lowerBound([10, 20, 30], 99)).toBe(3);
  });
  it("allocates one sub-pane per indicator that needs one", () => {
    const sub = item("1", { lines: [{ name: "rsi", color: "x", values: [1] }] }, [10], { overlay: false });
    const main = item("2", { lines: [{ name: "ma", color: "x", values: [1] }] }, [10]);
    const mixed = item("3", { lines: [{ name: "o", color: "x", pane: "sub", values: [1] }] }, [10]);
    const hOnly = item("4", { hlines: [{ price: 1 }] }, [10], { overlay: false });
    expect(subPaneKeys([sub, main, mixed, hOnly])).toEqual(["1", "3", "4"]);
  });
});
