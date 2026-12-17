import { describe, expect, it } from "vitest";
import { candleCacheControl, candleCacheTtlMs, candleHttpKey } from "@/lib/candleHttpCache";
import { Lru } from "@/lib/lru";

describe("chart caches", () => {
  it("keeps the newest keys and drops the least recently used", () => {
    const lru = new Lru<number>(3);
    lru.set("a", 1);
    lru.set("b", 2);
    lru.set("c", 3);
    expect(lru.get("a")).toBe(1);
    expect(lru.set("d", 4)).toBe("b");
    expect(lru.keys()).toEqual(["c", "a", "d"]);
  });

  it("caches the live window briefly and historical pages much longer", () => {
    expect(candleCacheTtlMs(undefined)).toBe(45_000);
    expect(candleCacheTtlMs(1_700_000_000)).toBe(6 * 60 * 60 * 1000);
    expect(candleCacheControl(undefined)).toBe("private, max-age=30");
    expect(candleCacheControl(1_700_000_000)).toBe("private, max-age=3600");
    expect(candleHttpKey("EURUSD", "1h", undefined, undefined)).not.toBe(candleHttpKey("EURUSD", "1h", 10, undefined));
  });
});
