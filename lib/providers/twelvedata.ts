import { twelveSymbol } from "@/lib/pairs";
import { normalizeBars } from "@/lib/providers/normalize";
import { ProviderError, type HistoryFetch, type HistoryFetchResult, type MarketDataProvider } from "@/lib/providers/types";
import type { Candle, Quote } from "@/lib/types";

/** Twelve Data free-plan caps. outputsize cannot exceed 5000; Basic is 8 credits/minute and 800/day. */
export const TWELVE_MAX_OUTPUT = 5000;
export const TWELVE_CREDITS_PER_MINUTE = 8;

export const TWELVE_NATIVE_MINUTES = [1, 5, 15, 30, 45, 60, 120, 240, 480];

const TD_INTERVAL: Record<number, string> = {
  1: "1min",
  5: "5min",
  15: "15min",
  30: "30min",
  45: "45min",
  60: "1h",
  120: "2h",
  240: "4h",
  480: "8h",
};

type Bucket = { tokens: number; resetAt: number };

const g = globalThis as unknown as { __twelveCredits?: Bucket };

function bucket(): Bucket {
  g.__twelveCredits ??= { tokens: TWELVE_CREDITS_PER_MINUTE, resetAt: Date.now() + 60_000 };
  return g.__twelveCredits;
}

export function creditsRemaining(): number {
  const state = bucket();
  if (Date.now() >= state.resetAt) {
    state.tokens = TWELVE_CREDITS_PER_MINUTE;
    state.resetAt = Date.now() + 60_000;
  }
  return state.tokens;
}

function takeCredits(n: number): void {
  const state = bucket();
  if (Date.now() >= state.resetAt) {
    state.tokens = TWELVE_CREDITS_PER_MINUTE;
    state.resetAt = Date.now() + 60_000;
  }
  if (state.tokens < n) {
    throw new ProviderError(
      "Twelve Data free plan allows 8 credits per minute. Cached history is being served; retry shortly.",
      "rate_limit",
    );
  }
  state.tokens -= n;
}

function refund(n: number): void {
  bucket().tokens = Math.min(TWELVE_CREDITS_PER_MINUTE, bucket().tokens + n);
}

/** Exported so tests can prove the request never asks for more than 5000 bars. */
export function twelveSeriesParams(args: {
  symbol: string;
  intervalSec: number;
  end: number;
  maxBars: number;
  apiKey: string;
}): URLSearchParams {
  const interval = TD_INTERVAL[Math.round(args.intervalSec / 60)];
  if (!interval) throw new ProviderError(`Twelve Data has no ${args.intervalSec}s bars`);
  const vendor = twelveSymbol(args.symbol);
  if (!vendor) throw new ProviderError(`${args.symbol} is not a Twelve Data symbol`);
  const outputsize = Math.min(TWELVE_MAX_OUTPUT, Math.max(1, Math.floor(args.maxBars)));
  const params = new URLSearchParams({
    symbol: vendor,
    interval,
    timezone: "UTC",
    order: "ASC",
    outputsize: String(outputsize),
    end_date: formatUtc(args.end - 1),
    apikey: args.apiKey,
  });
  return params;
}

export function createTwelveDataProvider(apiKey: string): MarketDataProvider {
  return {
    id: "twelvedata",
    nativeMinutes: TWELVE_NATIVE_MINUTES,
    async getCandles(req: HistoryFetch): Promise<HistoryFetchResult> {
      const outputsize = Math.min(TWELVE_MAX_OUTPUT, Math.max(1, Math.floor(req.maxBars)));
      takeCredits(1);
      try {
        const params = twelveSeriesParams({ ...req, maxBars: outputsize, apiKey });
        const json = await fetchTd(`/time_series?${params.toString()}`);
        const values = Array.isArray(json.values) ? json.values : [];
        const candles = normalizeBars(values.map(parseTdBar).filter((c): c is Candle => c != null), req.intervalSec).filter(
          (c) => c.time < req.end,
        );
        const truncated = candles.length >= outputsize;
        return { candles, truncated, exhausted: !truncated && candles.length < outputsize };
      } catch (error) {
        refund(1);
        throw error;
      }
    },
    async getQuotes(symbols: string[]): Promise<Quote[]> {
      const n = Math.min(symbols.length, creditsRemaining());
      if (n <= 0 || symbols.length === 0) return [];
      const batch = symbols.slice(0, n);
      takeCredits(batch.length);
      try {
        const params = new URLSearchParams({
          symbol: batch.map((s) => {
            const vendor = twelveSymbol(s);
            if (!vendor) throw new ProviderError(`${s} is not a Twelve Data symbol`);
            return vendor;
          }).join(","),
          apikey: apiKey,
        });
        const json = await fetchTd(`/quote?${params.toString()}`);
        return parseQuotes(json, batch);
      } catch (error) {
        refund(batch.length);
        throw error;
      }
    },
  };
}

function parseTdBar(row: TdBar): Candle | null {
  const time = Date.parse(`${row.datetime.replace(" ", "T")}Z`);
  const open = Number(row.open);
  const high = Number(row.high);
  const low = Number(row.low);
  const close = Number(row.close);
  if (!Number.isFinite(time) || !Number.isFinite(open) || !Number.isFinite(close)) return null;
  const volume = row.volume == null || row.volume === "" ? null : Number(row.volume);
  return {
    time: Math.floor(time / 1000),
    open,
    high: Number.isFinite(high) ? high : open,
    low: Number.isFinite(low) ? low : open,
    close,
    volume: volume != null && Number.isFinite(volume) && volume > 0 ? volume : null,
  };
}

function parseQuotes(json: TdQuoteResponse, symbols: string[]): Quote[] {
  const rows = Array.isArray(json) ? json : json.data ?? (json.symbol ? [json as TdQuote] : Object.values(json).filter(isQuote));
  const bySymbol = new Map<string, TdQuote>();
  for (const row of rows) {
    if (!isQuote(row) || row.status === "error") continue;
    const symbol = row.symbol?.replace("/", "").replace("-", "").toUpperCase();
    if (symbol) bySymbol.set(symbol, row);
  }
  const quotes: Quote[] = [];
  for (const symbol of symbols) {
    const row = bySymbol.get(symbol);
    const price = Number(row?.close ?? row?.price);
    if (!row || !Number.isFinite(price)) continue;
    const previous = Number(row.previous_close);
    const time = row.datetime ? Math.floor(Date.parse(`${row.datetime.replace(" ", "T")}Z`) / 1000) : Math.floor(Date.now() / 1000);
    quotes.push({
      symbol,
      price,
      previousClose: Number.isFinite(previous) ? previous : null,
      time: Number.isFinite(time) ? time : Math.floor(Date.now() / 1000),
    });
  }
  return quotes;
}

async function fetchTd(path: string): Promise<TdQuoteResponse & { values?: TdBar[] }> {
  const response = await fetch(`https://api.twelvedata.com${path}`, {
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  const json = (await response.json()) as TdQuoteResponse & { values?: TdBar[]; message?: string; code?: number; status?: string };
  if (!response.ok || json.status === "error") {
    const message = json.message || `Twelve Data HTTP ${response.status}`;
    const rate = response.status === 429 || /credit|limit|api credits/i.test(message);
    throw new ProviderError(message, rate ? "rate_limit" : "upstream");
  }
  return json;
}

function formatUtc(unixSec: number): string {
  return new Date(unixSec * 1000).toISOString().slice(0, 19).replace("T", " ");
}

function isQuote(value: unknown): value is TdQuote {
  return Boolean(value) && typeof value === "object" && "symbol" in (value as Record<string, unknown>);
}

type TdBar = { datetime: string; open: string; high: string; low: string; close: string; volume?: string };

type TdQuote = {
  symbol?: string;
  close?: string;
  price?: string;
  previous_close?: string;
  datetime?: string;
  status?: string;
};

type TdQuoteResponse = TdQuote & { data?: TdQuote[] };
