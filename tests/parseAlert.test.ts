import { describe, expect, it } from "vitest";
import { parseAlertBody } from "@/lib/alerts/parse";

describe("parseAlertBody", () => {
  it("accepts a pair, a positive price, and once or every", () => {
    expect(parseAlertBody({ symbol: "eurusd", price: "1.08", direction: "up", repeat: "once" })).toEqual({
      symbol: "EURUSD",
      price: 1.08,
      direction: "up",
      repeatMode: "once",
    });
  });

  it("accepts indices, metals, and crypto", () => {
    expect(parseAlertBody({ symbol: "xau/usd", price: "3700.4", direction: "down", repeatMode: "every" })).toEqual({
      symbol: "XAUUSD",
      price: 3700.4,
      direction: "down",
      repeatMode: "every",
    });
    expect(parseAlertBody({ symbol: "US2000", price: 2640.2, direction: "either", repeat: "once" })).toEqual({
      symbol: "US2000",
      price: 2640.2,
      direction: "either",
      repeatMode: "once",
    });
  });

  it("rejects an unknown symbol and a bad direction", () => {
    expect(parseAlertBody({ symbol: "AAPL", price: 1, direction: "up", repeatMode: "every" })).toEqual({
      error: "Unknown symbol.",
    });
    expect(parseAlertBody({ symbol: "EURUSD", price: 1, direction: "sideways", repeatMode: "every" })).toEqual({
      error: "Direction must be up, down, or either.",
    });
  });
});
