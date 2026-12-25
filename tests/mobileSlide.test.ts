import { describe, expect, it } from "vitest";
import {
  indexAfterDrag,
  orderTimeframes,
  reelNeighbors,
  releaseIndex,
  shouldSuppressTap,
  stepsFromDrag,
  wrapIndex,
} from "@/lib/mobileSlide";

describe("mobile vertical slide", () => {
  it("wraps indexes around the ends", () => {
    expect(wrapIndex(-1, 4)).toBe(3);
    expect(wrapIndex(4, 4)).toBe(0);
  });

  it("steps forward when sliding up and backward when sliding down", () => {
    expect(stepsFromDrag(-32)).toBe(1);
    expect(stepsFromDrag(-70)).toBe(2);
    expect(stepsFromDrag(32)).toBe(-1);
    expect(stepsFromDrag(10)).toBe(0);
  });

  it("wraps continuous scrubbing", () => {
    expect(indexAfterDrag(0, 32, 3)).toBe(2);
    expect(indexAfterDrag(2, -32, 3)).toBe(0);
  });

  it("commits a quick flick of at least 22px on release", () => {
    expect(releaseIndex(1, -24, 5, false)).toBe(2);
    expect(releaseIndex(1, 24, 5, false)).toBe(0);
    expect(releaseIndex(1, -12, 5, false)).toBe(1);
  });

  it("does not add an extra flick step after continuous scrubbing", () => {
    expect(releaseIndex(0, -40, 5, true)).toBe(1);
  });

  it("suppresses the tap that would open the sheet after a slide", () => {
    expect(shouldSuppressTap(-10, false)).toBe(true);
    expect(shouldSuppressTap(-4, true)).toBe(true);
    expect(shouldSuppressTap(-4, false)).toBe(false);
  });

  it("builds prev / current / next for the reel", () => {
    expect(reelNeighbors(["EURUSD", "GBPUSD", "AUDUSD"], 0)).toEqual({
      prev: "AUDUSD",
      current: "EURUSD",
      next: "GBPUSD",
    });
  });

  it("orders timeframes from shortest to longest", () => {
    expect(orderTimeframes(["1h", "1M", "5m", "1D", "15m", "1W", "4h", "1h"])).toEqual([
      "5m",
      "15m",
      "1h",
      "4h",
      "1D",
      "1W",
      "1M",
    ]);
  });
});
