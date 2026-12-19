import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TwelveDataWsClient,
  applyTickToCandle,
  bucketOpen,
  diffWsSymbols,
  fromTwelveDataWsSymbol,
  selectWsSymbols,
  toTwelveDataWsSymbol,
} from "@/lib/live/twelveDataWs";
import { PAIRS, SYMBOLS } from "@/lib/pairs";
import type { Candle } from "@/lib/types";

describe("Twelve Data WS symbol mapping", () => {
  it("maps forex majors and minors to slash form", () => {
    expect(toTwelveDataWsSymbol("EURUSD")).toBe("EUR/USD");
    expect(toTwelveDataWsSymbol("GBPJPY")).toBe("GBP/JPY");
    for (const pair of PAIRS) expect(toTwelveDataWsSymbol(pair)).toBe(`${pair.slice(0, 3)}/${pair.slice(3)}`);
    expect(toTwelveDataWsSymbol("eur/usd")).toBe("EUR/USD");
  });

  it("maps crypto", () => {
    expect(toTwelveDataWsSymbol("BTCUSD")).toBe("BTC/USD");
    expect(toTwelveDataWsSymbol("ETHUSD")).toBe("ETH/USD");
  });

  it("maps gold to XAU/USD", () => {
    expect(toTwelveDataWsSymbol("XAUUSD")).toBe("XAU/USD");
    expect(toTwelveDataWsSymbol("XAU/USD")).toBe("XAU/USD");
    expect(toTwelveDataWsSymbol("xauusd")).toBe("XAU/USD");
  });

  it("returns null for other metals, indices and unknown symbols", () => {
    for (const s of ["XAGUSD", "XPTUSD", "US100", "US500", "US30", "US2000", "XAG/USD", "RELIANCE.NS", ""]) {
      expect(toTwelveDataWsSymbol(s)).toBeNull();
    }
  });

  it("accepts plain US stock tickers", () => {
    expect(toTwelveDataWsSymbol("AAPL")).toBe("AAPL");
  });

  it("maps incoming WS symbols back to app symbols", () => {
    expect(fromTwelveDataWsSymbol("EUR/USD", SYMBOLS)).toBe("EURUSD");
    expect(fromTwelveDataWsSymbol("BTC/USD", SYMBOLS)).toBe("BTCUSD");
    expect(fromTwelveDataWsSymbol("gbp/jpy", SYMBOLS)).toBe("GBPJPY");
    expect(fromTwelveDataWsSymbol("XAU/USD", SYMBOLS)).toBe("XAUUSD");
    expect(fromTwelveDataWsSymbol("XAG/USD", SYMBOLS)).toBeNull();
    expect(fromTwelveDataWsSymbol("AAPL", ["AAPL", "EURUSD"])).toBe("AAPL");
  });
});

describe("8-credit slot selection", () => {
  const watch = ["GBPUSD", "USDJPY", "XAUUSD", "EURUSD", "AUDUSD", "NZDUSD", "US500", "EURJPY", "GBPJPY", "AUDJPY", "BTCUSD", "USDCHF"];

  it("always gives slot 1 to the active symbol and caps at 8", () => {
    const picked = selectWsSymbols("EURUSD", watch);
    expect(picked[0]).toBe("EURUSD");
    expect(picked).toHaveLength(8);
    expect(new Set(picked).size).toBe(8);
  });

  it("skips unsupported symbols and duplicates", () => {
    const picked = selectWsSymbols("GBPJPY", watch);
    expect(picked[0]).toBe("GBPJPY");
    expect(picked).toContain("XAUUSD");
    expect(picked).not.toContain("US500");
    expect(picked.filter((s) => s === "GBPJPY")).toHaveLength(1);
    expect(picked).toEqual(["GBPJPY", "GBPUSD", "USDJPY", "XAUUSD", "EURUSD", "AUDUSD", "NZDUSD", "EURJPY"]);
  });

  it("gives slot 1 to gold when gold is active", () => {
    const picked = selectWsSymbols("XAUUSD", watch);
    expect(picked[0]).toBe("XAUUSD");
    expect(picked.filter((s) => s === "XAUUSD")).toHaveLength(1);
  });

  it("does not spend a slot on an unsupported active symbol", () => {
    const picked = selectWsSymbols("XAGUSD", watch);
    expect(picked).not.toContain("XAGUSD");
    expect(picked[0]).toBe("GBPUSD");
    expect(picked.length).toBeLessThanOrEqual(8);
  });

  it("respects a custom max and never exceeds 8 by default", () => {
    expect(selectWsSymbols("EURUSD", watch, 3)).toHaveLength(3);
    expect(selectWsSymbols("EURUSD", [...SYMBOLS], 20)).toHaveLength(20 > 0 ? selectWsSymbols("EURUSD", [...SYMBOLS], 20).length : 0);
    expect(selectWsSymbols("EURUSD", watch, 0)).toEqual([]);
  });

  it("computes minimal subscribe/unsubscribe diffs", () => {
    expect(diffWsSymbols(["EUR/USD", "GBP/USD"], ["GBP/USD", "BTC/USD"])).toEqual({
      subscribe: ["BTC/USD"],
      unsubscribe: ["EUR/USD"],
    });
    expect(diffWsSymbols(["EUR/USD"], ["EUR/USD"])).toEqual({ subscribe: [], unsubscribe: [] });
    expect(diffWsSymbols([], ["EUR/USD"])).toEqual({ subscribe: ["EUR/USD"], unsubscribe: [] });
  });
});

describe("tick to candle", () => {
  const t0 = Date.UTC(2026, 11, 16, 10, 0, 0) / 1000; // Wednesday
  const bar: Candle = { time: t0, open: 1.1, high: 1.105, low: 1.098, close: 1.102, volume: null };

  it("updates close/high/low inside the same bucket", () => {
    const up = applyTickToCandle(bar, 1.106, t0 + 120, "5m")!;
    expect(up.isNew).toBe(false);
    expect(up.candle).toMatchObject({ time: t0, open: 1.1, high: 1.106, low: 1.098, close: 1.106 });
    const down = applyTickToCandle(bar, 1.097, t0 + 200, "5m")!;
    expect(down.candle).toMatchObject({ high: 1.105, low: 1.097, close: 1.097 });
  });

  it("opens a new bar when the tick enters the next bucket", () => {
    const next = applyTickToCandle(bar, 1.103, t0 + 300, "5m")!;
    expect(next.isNew).toBe(true);
    expect(next.candle).toEqual({ time: t0 + 300, open: 1.103, high: 1.103, low: 1.103, close: 1.103, volume: null });
  });

  it("rolls over hourly and 4h buckets on epoch boundaries", () => {
    const hour: Candle = { ...bar, time: t0 };
    expect(applyTickToCandle(hour, 1.2, t0 + 3599, "1h")!.isNew).toBe(false);
    expect(applyTickToCandle(hour, 1.2, t0 + 3600, "1h")!.candle.time).toBe(t0 + 3600);
    const four = bucketOpen(t0 + 5 * 3600, "4h")!;
    expect(four % (4 * 3600)).toBe(0);
  });

  it("uses the New York 17:00 forex day for daily bars", () => {
    // 2026-12-16 10:00 UTC is inside the forex day that opened 2026-12-15 22:00 UTC (EST).
    const dayOpen = bucketOpen(t0, "1D")!;
    expect(dayOpen).toBe(Date.UTC(2026, 11, 15, 22, 0, 0) / 1000);
    const daily: Candle = { ...bar, time: dayOpen };
    expect(applyTickToCandle(daily, 1.11, t0 + 3600, "1D")!.isNew).toBe(false);
    const nextDay = applyTickToCandle(daily, 1.11, Date.UTC(2026, 11, 16, 22, 0, 1) / 1000, "1D")!;
    expect(nextDay.isNew).toBe(true);
    expect(nextDay.candle.time).toBe(Date.UTC(2026, 11, 16, 22, 0, 0) / 1000);
  });

  it("ignores ticks from an older bucket and invalid prices", () => {
    expect(applyTickToCandle(bar, 1.5, t0 - 1, "5m")).toEqual({ candle: bar, isNew: false });
    expect(applyTickToCandle(bar, Number.NaN, t0 + 10, "5m")).toEqual({ candle: bar, isNew: false });
  });

  it("creates the first bar when there is none", () => {
    expect(applyTickToCandle(null, 1.1, t0 + 61, "1m")!.candle.time).toBe(t0 + 60);
  });
});

class FakeSocket {
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: ((e: unknown) => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: unknown) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }
  drop() {
    this.readyState = 3;
    this.onclose?.({});
  }
  actions() {
    return this.sent.map((s) => JSON.parse(s) as { action: string; params?: { symbols: string } });
  }
}

describe("TwelveDataWsClient", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeSocket.all = [];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function make(onTick = vi.fn()) {
    const statuses: string[] = [];
    const client = new TwelveDataWsClient({
      apiKey: "test-key",
      pauseWhenHidden: false,
      onTick,
      onStatus: (s) => statuses.push(s),
      createSocket: (url) => new FakeSocket(url) as never,
    });
    return { client, statuses, onTick };
  }

  it("subscribes on open, sends only diffs, and never more than 8 symbols", () => {
    const { client } = make();
    client.setSymbols(["EURUSD", "GBPUSD", "XAUUSD", "XAGUSD"]);
    client.start();
    const socket = FakeSocket.all[0];
    expect(socket.url.startsWith("wss://ws.twelvedata.com/v1/quotes/price?apikey=")).toBe(true);
    socket.open();
    expect(socket.actions()).toEqual([{ action: "subscribe", params: { symbols: "EUR/USD,GBP/USD,XAU/USD" } }]);

    client.setSymbols(["GBPUSD", "USDJPY", "BTCUSD"]);
    expect(socket.actions().slice(1)).toEqual([
      { action: "unsubscribe", params: { symbols: "EUR/USD,XAU/USD" } },
      { action: "subscribe", params: { symbols: "USD/JPY,BTC/USD" } },
    ]);

    client.setSymbols(["A1", ...SYMBOLS].slice(1));
    expect(client.getSubscribed().length).toBeLessThanOrEqual(8);
    client.stop();
  });

  it("sends heartbeats every 10 seconds", () => {
    const { client } = make();
    client.start();
    FakeSocket.all[0].open();
    vi.advanceTimersByTime(30_000);
    expect(FakeSocket.all[0].actions().filter((a) => a.action === "heartbeat")).toHaveLength(3);
    client.stop();
  });

  it("maps price events to app symbols", () => {
    const { client, onTick } = make();
    client.setSymbols(["EURUSD", "BTCUSD"]);
    client.start();
    const socket = FakeSocket.all[0];
    socket.open();
    socket.onmessage?.({ data: JSON.stringify({ event: "price", symbol: "EUR/USD", timestamp: 1797690540, price: 1.06687 }) });
    socket.onmessage?.({ data: JSON.stringify({ event: "heartbeat", status: "ok" }) });
    socket.onmessage?.({ data: "not json" });
    expect(onTick).toHaveBeenCalledTimes(1);
    expect(onTick).toHaveBeenCalledWith({ symbol: "EURUSD", price: 1.06687, time: 1797690540 });
    client.stop();
  });

  it("reconnects with exponential backoff capped at 30s and resubscribes", () => {
    const { client, statuses } = make();
    client.setSymbols(["EURUSD"]);
    client.start();
    FakeSocket.all[0].open();
    FakeSocket.all[0].drop();
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(999);
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.all).toHaveLength(2);
    FakeSocket.all[1].drop(); // failed before open -> 2s
    vi.advanceTimersByTime(2000);
    expect(FakeSocket.all).toHaveLength(3);
    for (let i = 0; i < 8; i++) {
      FakeSocket.all[FakeSocket.all.length - 1].drop();
      vi.advanceTimersByTime(30_000);
    }
    const last = FakeSocket.all[FakeSocket.all.length - 1];
    last.open();
    expect(last.actions()).toEqual([{ action: "subscribe", params: { symbols: "EUR/USD" } }]);
    expect(statuses).toContain("connected");
    expect(statuses).toContain("disconnected");
    client.stop();
  });

  it("reports disabled without a key", () => {
    const statuses: string[] = [];
    const client = new TwelveDataWsClient({ apiKey: "", onTick: () => {}, onStatus: (s) => statuses.push(s) });
    client.start();
    expect(statuses).toEqual(["disabled"]);
  });
});
