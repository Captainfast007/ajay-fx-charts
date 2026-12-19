import { forexDayBucketOpen, forexWeekBucketOpen } from "@/lib/fxCalendar";
import { epochSeconds, parseInterval, type Interval } from "@/lib/intervals";
import { INSTRUMENTS, getInstrument } from "@/lib/pairs";
import type { Candle } from "@/lib/types";

/**
 * Twelve Data real-time price WebSocket helpers (browser side).
 * Free Basic plan: 8 concurrent WebSocket symbols. REST history stays on the
 * existing providers so the 800/day REST budget is not spent on ticks.
 */

export const TWELVE_WS_URL = "wss://ws.twelvedata.com/v1/quotes/price";
export const TWELVE_WS_MAX_SYMBOLS = 8;
export const TWELVE_WS_HEARTBEAT_MS = 10_000;
export const TWELVE_WS_MAX_BACKOFF_MS = 30_000;

export type WsStatus = "connected" | "connecting" | "disconnected" | "disabled";

export type LiveTick = {
  /** App symbol, e.g. EURUSD. */
  symbol: string;
  price: number;
  /** Unix seconds. */
  time: number;
};

/**
 * App symbol -> Twelve Data WS symbol. Forex majors/minors and crypto are on
 * the free plan, and so is gold (XAU/USD), which this key streams live.
 * Other metals (XAG/USD, XPT/USD), indices, and NSE stay null so they keep
 * the REST refresh and never burn a WS credit.
 */
export function toTwelveDataWsSymbol(symbol: string): string | null {
  const raw = symbol.trim().toUpperCase();
  const compact = raw.replaceAll("/", "").replaceAll("-", "");
  const instrument = getInstrument(compact);
  if (instrument) {
    if (instrument.category === "forex" || instrument.category === "crypto" || compact === "XAUUSD") {
      return `${compact.slice(0, 3)}/${compact.slice(3)}`;
    }
    return null;
  }
  // Plain US stock tickers (AAPL, BRK.B) are real-time on the free plan.
  if (/^[A-Z]{1,5}(\.[A-Z])?$/.test(raw) && !/^(XAU|XAG|XPT|XPD)/.test(raw)) return raw;
  return null;
}

/** Incoming WS symbol -> the app's canonical symbol, preferring known app symbols. */
export function fromTwelveDataWsSymbol(wsSymbol: string, appSymbols: readonly string[]): string | null {
  const target = wsSymbol.trim().toUpperCase();
  if (!target) return null;
  for (const app of appSymbols) {
    if (toTwelveDataWsSymbol(app) === target) return app;
  }
  // Only symbols we would subscribe to map back; gold/silver/indices stay unmapped.
  const compact = target.replaceAll("/", "").replaceAll("-", "");
  if (appSymbols.includes(compact) && toTwelveDataWsSymbol(compact)) return compact;
  return null;
}

/**
 * Slot 1 is always the active symbol (when it can stream). Remaining slots are
 * filled with unique supported watchlist symbols, in watchlist order, capped at maxSymbols.
 */
export function selectWsSymbols(activeSymbol: string, watchlistSymbols: readonly string[], maxSymbols = TWELVE_WS_MAX_SYMBOLS): string[] {
  const cap = Math.max(0, Math.floor(maxSymbols));
  if (cap === 0) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (symbol: string) => {
    const key = symbol.trim().toUpperCase();
    if (!key || seen.has(key) || out.length >= cap) return;
    if (!toTwelveDataWsSymbol(key)) return;
    seen.add(key);
    out.push(key);
  };
  add(activeSymbol);
  for (const symbol of watchlistSymbols) add(symbol);
  return out;
}

/** Minimal subscribe/unsubscribe diff between what is subscribed and what is wanted. */
export function diffWsSymbols(current: readonly string[], desired: readonly string[]): { subscribe: string[]; unsubscribe: string[] } {
  const have = new Set(current);
  const want = new Set(desired);
  return {
    subscribe: [...want].filter((s) => !have.has(s)),
    unsubscribe: [...have].filter((s) => !want.has(s)),
  };
}

/** Timeframe as the app writes it ("15m", "4h", "1D") or a parsed Interval. */
export type TimeframeInput = string | Interval;

function toInterval(timeframe: TimeframeInput): Interval | null {
  return typeof timeframe === "string" ? parseInterval(timeframe) : timeframe;
}

/** Open time (unix seconds) of the chart bar that contains `timestampSec`. */
export function bucketOpen(timestampSec: number, timeframe: TimeframeInput): number | null {
  const interval = toInterval(timeframe);
  if (!interval) return null;
  if (interval.unit === "day") return forexDayBucketOpen(timestampSec, interval.count);
  if (interval.unit === "week") return forexWeekBucketOpen(timestampSec, interval.count);
  const seconds = epochSeconds(interval);
  if (seconds == null || seconds <= 0) return null;
  return Math.floor(timestampSec / seconds) * seconds;
}

export type TickCandleResult = {
  candle: Candle;
  /** True when the tick opened a new bar (caller may need to append rather than replace). */
  isNew: boolean;
};

/**
 * Apply a live price to the latest bar.
 * - Same bucket: update close, extend high/low.
 * - Next bucket: open a new bar at the bucket open, O=H=L=C=price.
 * - Older bucket, or no valid price: return the last bar unchanged.
 */
export function applyTickToCandle(
  lastCandle: Candle | null | undefined,
  price: number,
  timestampSec: number,
  timeframe: TimeframeInput,
): TickCandleResult | null {
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(timestampSec)) {
    return lastCandle ? { candle: lastCandle, isNew: false } : null;
  }
  const open = bucketOpen(timestampSec, timeframe);
  if (open == null) return lastCandle ? { candle: lastCandle, isNew: false } : null;
  if (!lastCandle) {
    return { candle: { time: open, open: price, high: price, low: price, close: price, volume: null }, isNew: true };
  }
  if (open > lastCandle.time) {
    return {
      candle: { time: open, open: price, high: price, low: price, close: price, volume: lastCandle.volume == null ? null : 0 },
      isNew: true,
    };
  }
  if (open < lastCandle.time) return { candle: lastCandle, isNew: false };
  return {
    candle: {
      ...lastCandle,
      high: Math.max(lastCandle.high, price),
      low: Math.min(lastCandle.low, price),
      close: price,
    },
    isNew: false,
  };
}

/** All app symbols that can stream, handy for reverse mapping. */
export const WS_APP_SYMBOLS: readonly string[] = INSTRUMENTS.map((i) => i.symbol).filter((s) => toTwelveDataWsSymbol(s) != null);

type SocketLike = {
  readyState: number;
  send(data: string): void;
  close(): void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
};

export type TwelveDataWsOptions = {
  apiKey: string;
  /** App symbols the incoming ticks can map to (defaults to all streamable instruments). */
  appSymbols?: readonly string[];
  maxSymbols?: number;
  onTick: (tick: LiveTick) => void;
  onStatus?: (status: WsStatus) => void;
  /** Pause while the tab is hidden (default true). */
  pauseWhenHidden?: boolean;
  createSocket?: (url: string) => SocketLike;
};

const OPEN = 1;

export class TwelveDataWsClient {
  private readonly opts: Required<Pick<TwelveDataWsOptions, "maxSymbols" | "pauseWhenHidden">> & TwelveDataWsOptions;
  private socket: SocketLike | null = null;
  private desired: string[] = [];
  private subscribed: string[] = [];
  private status: WsStatus = "disconnected";
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private attempts = 0;
  private stopped = true;
  private hiddenPaused = false;
  private visibilityHandler: (() => void) | null = null;

  constructor(options: TwelveDataWsOptions) {
    this.opts = {
      ...options,
      maxSymbols: Math.min(TWELVE_WS_MAX_SYMBOLS, Math.max(0, options.maxSymbols ?? TWELVE_WS_MAX_SYMBOLS)),
      pauseWhenHidden: options.pauseWhenHidden ?? true,
    };
  }

  getStatus(): WsStatus {
    return this.status;
  }

  /** App symbols currently wanted (already capped). */
  getDesired(): string[] {
    return [...this.desired];
  }

  /** WS symbols currently subscribed on the open socket. */
  getSubscribed(): string[] {
    return [...this.subscribed];
  }

  start(): void {
    if (!this.opts.apiKey) {
      this.setStatus("disabled");
      return;
    }
    this.stopped = false;
    if (this.opts.pauseWhenHidden && typeof document !== "undefined") {
      this.visibilityHandler = () => {
        if (document.visibilityState === "hidden") {
          this.hiddenPaused = true;
          this.teardownSocket();
          this.setStatus("disconnected");
        } else if (this.hiddenPaused) {
          this.hiddenPaused = false;
          this.attempts = 0;
          this.connect();
        }
      };
      document.addEventListener("visibilitychange", this.visibilityHandler);
      if (document.visibilityState === "hidden") {
        this.hiddenPaused = true;
        this.setStatus("disconnected");
        return;
      }
    }
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.visibilityHandler && typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.visibilityHandler);
      this.visibilityHandler = null;
    }
    this.teardownSocket();
    this.setStatus(this.opts.apiKey ? "disconnected" : "disabled");
  }

  /** Set the wanted app symbols. Computes a minimal diff against current subscriptions. */
  setSymbols(symbols: readonly string[]): void {
    const next: string[] = [];
    for (const symbol of symbols) {
      const key = symbol.trim().toUpperCase();
      if (next.length >= this.opts.maxSymbols) break;
      if (!toTwelveDataWsSymbol(key) || next.includes(key)) continue;
      next.push(key);
    }
    this.desired = next;
    this.syncSubscriptions();
  }

  private wsOf(appSymbol: string): string | null {
    return toTwelveDataWsSymbol(appSymbol);
  }

  private syncSubscriptions(): void {
    const socket = this.socket;
    if (!socket || socket.readyState !== OPEN) return;
    const wantWs = this.desired.map((s) => this.wsOf(s)).filter((s): s is string => s != null).slice(0, this.opts.maxSymbols);
    const { subscribe, unsubscribe } = diffWsSymbols(this.subscribed, wantWs);
    if (unsubscribe.length) {
      socket.send(JSON.stringify({ action: "unsubscribe", params: { symbols: unsubscribe.join(",") } }));
    }
    if (subscribe.length) {
      socket.send(JSON.stringify({ action: "subscribe", params: { symbols: subscribe.join(",") } }));
    }
    this.subscribed = wantWs;
  }

  private connect(): void {
    if (this.stopped || this.hiddenPaused || this.socket) return;
    this.setStatus("connecting");
    let socket: SocketLike;
    try {
      const url = `${TWELVE_WS_URL}?apikey=${encodeURIComponent(this.opts.apiKey)}`;
      socket = this.opts.createSocket ? this.opts.createSocket(url) : (new WebSocket(url) as unknown as SocketLike);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.attempts = 0;
      this.subscribed = [];
      this.setStatus("connected");
      this.syncSubscriptions();
      this.heartbeat = setInterval(() => {
        if (this.socket === socket && socket.readyState === OPEN) {
          try {
            socket.send(JSON.stringify({ action: "heartbeat" }));
          } catch {
            /* close handler reconnects */
          }
        }
      }, TWELVE_WS_HEARTBEAT_MS);
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      this.handleMessage(event.data);
    };
    socket.onerror = () => {
      /* onclose follows */
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.clearHeartbeat();
      this.socket = null;
      this.subscribed = [];
      if (this.stopped || this.hiddenPaused) {
        this.setStatus("disconnected");
        return;
      }
      this.setStatus("disconnected");
      this.scheduleReconnect();
    };
  }

  private handleMessage(data: unknown): void {
    if (typeof data !== "string") return;
    let msg: { event?: string; symbol?: string; price?: number | string; timestamp?: number | string };
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (msg.event !== "price" || typeof msg.symbol !== "string") return;
    const price = Number(msg.price);
    if (!Number.isFinite(price) || price <= 0) return;
    const appSymbols = this.opts.appSymbols ?? WS_APP_SYMBOLS;
    const symbol =
      fromTwelveDataWsSymbol(msg.symbol, this.desired) ?? fromTwelveDataWsSymbol(msg.symbol, appSymbols);
    if (!symbol) return;
    const ts = Number(msg.timestamp);
    const time = Number.isFinite(ts) && ts > 0 ? (ts > 1e12 ? Math.floor(ts / 1000) : Math.floor(ts)) : Math.floor(Date.now() / 1000);
    this.opts.onTick({ symbol, price, time });
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.hiddenPaused || this.reconnectTimer) return;
    const delay = Math.min(TWELVE_WS_MAX_BACKOFF_MS, 1000 * 2 ** this.attempts);
    this.attempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private teardownSocket(): void {
    this.clearHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const socket = this.socket;
    this.socket = null;
    this.subscribed = [];
    if (socket) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onclose = null;
      socket.onerror = null;
      try {
        socket.close();
      } catch {
        /* ignore */
      }
    }
  }

  private clearHeartbeat(): void {
    if (this.heartbeat) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
  }

  private setStatus(status: WsStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.opts.onStatus?.(status);
  }
}
