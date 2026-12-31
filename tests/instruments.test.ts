import { describe, expect, it } from "vitest";
import {
  PAIRS,
  SYMBOLS,
  formatPair,
  formatPrice,
  normalizePair,
  priceDigits,
  priceMinMove,
  twelveSymbol,
  yahooTicker,
} from "@/lib/pairs";
import { routeMarketData, usesYahooFeed } from "@/lib/providers/route";
import type { HistoryFetch, MarketDataProvider } from "@/lib/providers/types";
import type { Quote } from "@/lib/types";

const ADDED = ["US100", "US500", "US30", "US2000", "XAUUSD", "XAGUSD", "XPTUSD", "BTCUSD", "ETHUSD"];

describe("instrument catalog", () => {
  it("keeps the forex pairs and adds indices, metals, and crypto", () => {
    expect(PAIRS).toHaveLength(22);
    expect(PAIRS).toContain("USDCAD");
    expect(SYMBOLS.slice(0, PAIRS.length)).toEqual([...PAIRS]);
    expect(SYMBOLS.slice(PAIRS.length)).toEqual(ADDED);
  });

  it("normalizes slashes and hyphens and rejects unknown tickers", () => {
    expect(normalizePair("xau/usd")).toBe("XAUUSD");
    expect(normalizePair("btc-usd")).toBe("BTCUSD");
    expect(normalizePair(" us100 ")).toBe("US100");
    expect(normalizePair("NQ=F")).toBeNull();
    expect(normalizePair("AAPL")).toBeNull();
  });

  it("formats labels and price precision per asset class", () => {
    expect(formatPair("EURUSD")).toBe("EUR/USD");
    expect(formatPair("USDJPY")).toBe("USD/JPY");
    expect(formatPair("US2000")).toBe("US2000");
    expect(formatPair("US100")).toBe("US100");
    expect(formatPair("XAUUSD")).toBe("XAU/USD");
    expect(formatPair("BTCUSD")).toBe("BTC/USD");
    expect(formatPrice("USDJPY", 150.1)).toBe("150.100");
    expect(formatPrice("EURUSD", 1.0705)).toBe("1.07050");
    expect(formatPrice("US500", 7118.25)).toBe("7118.25");
    expect(formatPrice("XAUUSD", 3701.4)).toBe("3701.40");
    expect(formatPrice("XAGUSD", 43.525)).toBe("43.525");
    expect(formatPrice("BTCUSD", 44953.7)).toBe("44953.70");
    expect(priceDigits("XPTUSD")).toBe(2);
    expect(priceMinMove("XAGUSD")).toBe(0.001);
    expect(priceMinMove("EURUSD")).toBe(0.00001);
    expect(priceMinMove("US30")).toBe(0.01);
  });

  it("maps Yahoo tickers and leaves non-forex off Twelve Data", () => {
    expect(yahooTicker("EURUSD")).toBe("EURUSD=X");
    expect(yahooTicker("US100")).toBe("NQ=F");
    expect(yahooTicker("US500")).toBe("ES=F");
    expect(yahooTicker("US30")).toBe("YM=F");
    expect(yahooTicker("US2000")).toBe("RTY=F");
    expect(yahooTicker("XAUUSD")).toBe("GC=F");
    expect(yahooTicker("XAGUSD")).toBe("SI=F");
    expect(yahooTicker("XPTUSD")).toBe("PL=F");
    expect(yahooTicker("BTCUSD")).toBe("BTC-USD");
    expect(yahooTicker("ETHUSD")).toBe("ETH-USD");
    expect(twelveSymbol("GBPUSD")).toBe("GBP/USD");
    for (const symbol of ADDED) expect(twelveSymbol(symbol)).toBeNull();
  });
});

describe("market data routing", () => {
  function fake(id: string, nativeMinutes: number[]): MarketDataProvider & { candles: string[]; quotes: string[][] } {
    return {
      id,
      nativeMinutes,
      candles: [],
      quotes: [],
      async getCandles(req: HistoryFetch) {
        this.candles.push(req.symbol);
        return { candles: [], truncated: false };
      },
      async getQuotes(symbols: string[]): Promise<Quote[]> {
        this.quotes.push(symbols);
        if (symbols.includes("BOOM")) throw new Error("upstream down");
        return symbols.map((symbol) => ({ symbol, price: 1, previousClose: null, time: 0 }));
      },
    };
  }

  it("reads forex from the primary feed and everything else from Yahoo", async () => {
    const primary = fake("twelvedata", [1, 5, 15, 30, 45, 60, 120, 240, 480]);
    const yahoo = fake("yahoo", [1, 2, 5, 15, 30, 60, 90, 240]);
    const routed = routeMarketData(primary, yahoo);
    expect(routed.nativeMinutesFor?.("EURUSD")).toEqual(primary.nativeMinutes);
    expect(routed.nativeMinutesFor?.("US100")).toEqual(yahoo.nativeMinutes);
    expect(routed.nativeMinutesFor?.("XAUUSD")).toEqual(yahoo.nativeMinutes);
    expect(routed.nativeMinutesFor?.("BTCUSD")).toEqual(yahoo.nativeMinutes);
    expect(usesYahooFeed("ETHUSD", "twelvedata")).toBe(true);
    expect(usesYahooFeed("USDJPY", "twelvedata")).toBe(false);

    await routed.getCandles({ symbol: "US500", intervalSec: 3600, start: 0, end: 10, maxBars: 10 });
    await routed.getCandles({ symbol: "EURUSD", intervalSec: 3600, start: 0, end: 10, maxBars: 10 });
    expect(yahoo.candles).toEqual(["US500"]);
    expect(primary.candles).toEqual(["EURUSD"]);

    const quotes = await routed.getQuotes(["EURUSD", "ETHUSD", "XAGUSD", "US30"]);
    expect(quotes.map((quote) => quote.symbol).sort()).toEqual(["ETHUSD", "EURUSD", "US30", "XAGUSD"]);
    expect(primary.quotes).toEqual([["EURUSD"]]);
    expect(yahoo.quotes).toEqual([["ETHUSD", "XAGUSD", "US30"]]);
  });

  it("returns the Yahoo quotes when the forex feed fails", async () => {
    const primary = fake("twelvedata", [60]);
    primary.getQuotes = async () => {
      throw new Error("upstream down");
    };
    const yahoo = fake("yahoo", [60]);
    const routed = routeMarketData(primary, yahoo);
    const quotes = await routed.getQuotes(["EURUSD", "BTCUSD"]);
    expect(quotes.map((quote) => quote.symbol)).toEqual(["BTCUSD"]);
  });

  it("does not wrap a Yahoo primary", () => {
    const yahoo = fake("yahoo", [60]);
    expect(routeMarketData(yahoo, yahoo)).toBe(yahoo);
  });
});
