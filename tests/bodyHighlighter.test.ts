import { describe, expect, it } from "vitest";
import { bodyBarColor, bodyRatioPercent } from "@/lib/bodyHighlighter";
import { DEFAULT_BODY_RANGES } from "@/lib/types";

describe("candle body highlighter", () => {
  it("measures body size against the high-low range", () => {
    expect(bodyRatioPercent({ open: 1, high: 2, low: 0, close: 1.5 })).toBe(25);
    expect(bodyRatioPercent({ open: 1, high: 1, low: 1, close: 1 })).toBe(0);
    expect(bodyRatioPercent({ open: 10, high: 12, low: 8, close: 8 })).toBe(50);
  });

  it("colors up and down bars inside each range and leaves the rest alone", () => {
    const smallUp = { open: 1, high: 1.1, low: 0, close: 1.05 };
    expect(bodyRatioPercent(smallUp)).toBeCloseTo(4.545);
    expect(bodyBarColor(smallUp)).toBe("#4CAF50");
    const smallDown = { open: 1.05, high: 1.1, low: 0, close: 1 };
    expect(bodyBarColor(smallDown)).toBe("#FF5252");
    const mid = { open: 0, high: 1, low: 0, close: 0.6 };
    expect(bodyBarColor(mid)).toBe("#00E676");
    const largeDown = { open: 1, high: 1, low: 0, close: 0.2 };
    expect(bodyBarColor(largeDown)).toBe("#9C27B0");
    expect(bodyBarColor({ open: 1, high: 2, low: 0, close: 1 })).toBeNull();
  });

  it("lets a later range win when the percent overlaps", () => {
    const ranges = [
      { ...DEFAULT_BODY_RANGES[0], min: 0, max: 100 },
      { ...DEFAULT_BODY_RANGES[1], min: 40, max: 80 },
      { ...DEFAULT_BODY_RANGES[2], min: 70, max: 100 },
    ] as const;
    expect(bodyBarColor({ open: 0, high: 1, low: 0, close: 0.75 }, ranges)).toBe("#00897B");
    expect(bodyBarColor({ open: 0, high: 1, low: 0, close: 0.55 }, ranges)).toBe("#00E676");
    expect(bodyBarColor({ open: 1, high: 1, low: 0, close: 0.1 }, ranges)).toBe("#9C27B0");
  });

  it("treats a flat close as an up bar", () => {
    const ranges = [
      { min: 0, max: 10, up: "#4CAF50", down: "#FF5252" },
      DEFAULT_BODY_RANGES[1],
      DEFAULT_BODY_RANGES[2],
    ] as const;
    expect(bodyBarColor({ open: 1, high: 1.2, low: 0.8, close: 1 }, ranges)).toBe("#4CAF50");
  });
});
