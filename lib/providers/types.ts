import type { Candle, Quote } from "@/lib/types";

export type HistoryFetch = {
  symbol: string;
  intervalSec: number;
  /** Inclusive. */
  start: number;
  /** Exclusive. */
  end: number;
  /** Hard cap. Twelve Data must never request more than 5000. */
  maxBars: number;
};

export type HistoryFetchResult = {
  /** Ascending. May extend before `start` when the vendor returns a full page. */
  candles: Candle[];
  /** True when the vendor cut the response and older bars before the oldest candle may exist. */
  truncated: boolean;
  /** True when the vendor has no bars older than this page. */
  exhausted?: boolean;
};

export interface MarketDataProvider {
  readonly id: string;
  readonly nativeMinutes: number[];
  /** Bar sizes for one symbol, when a routed feed differs from `nativeMinutes`. */
  nativeMinutesFor?(symbol: string): number[];
  getCandles(req: HistoryFetch): Promise<HistoryFetchResult>;
  getQuotes(symbols: string[]): Promise<Quote[]>;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly code: "rate_limit" | "upstream" | "config" = "upstream",
  ) {
    super(message);
    this.name = "ProviderError";
  }
}
