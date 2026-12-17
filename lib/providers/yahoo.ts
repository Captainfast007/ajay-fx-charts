import { yahooTicker } from "@/lib/pairs";
import { normalizeBars } from "@/lib/providers/normalize";
import { ProviderError, type HistoryFetch, type HistoryFetchResult, type MarketDataProvider } from "@/lib/providers/types";
import type { Candle, Quote } from "@/lib/types";

/** Intervals the Yahoo chart endpoint currently serves for FX. 4h is native; 3h, 6h, 45m are not. */
export const YAHOO_NATIVE_MINUTES = [1, 2, 5, 15, 30, 60, 90, 240];

const YAHOO_INTERVAL: Record<number, string> = {
  1: "1m",
  2: "2m",
  5: "5m",
  15: "15m",
  30: "30m",
  60: "1h",
  90: "90m",
  240: "4h",
};

const UA = "Mozilla/5.0 (compatible; AjayFX/1.0)";

export function createYahooProvider(): MarketDataProvider {
  return {
    id: "yahoo",
    nativeMinutes: YAHOO_NATIVE_MINUTES,
    async getCandles(req: HistoryFetch): Promise<HistoryFetchResult> {
      const interval = YAHOO_INTERVAL[Math.round(req.intervalSec / 60)];
      if (!interval) {
        throw new ProviderError(`Yahoo has no ${req.intervalSec}s bars`);
      }
      // Yahoo rejects an hourly window much past ~730 days with HTTP 422.
      // Keep the recent side and let the caller page backward.
      let start = req.start;
      let shortened = false;
      let payload = await fetchChart(req.symbol, interval, start, req.end);
      while (payload.status === 422 && req.end - start > 14 * 86_400) {
        start = Math.floor((start + req.end) / 2);
        shortened = true;
        payload = await fetchChart(req.symbol, interval, start, req.end);
      }
      if (payload.status === 422 || !payload.json) return { candles: [], truncated: false, exhausted: false };
      const result = payload.json.chart?.result?.[0];
      if (!result?.timestamp) {
        const description = payload.json.chart?.error?.description;
        if (description) throw new ProviderError(`Yahoo: ${description}`);
        return { candles: [], truncated: false, exhausted: false };
      }
      const candles = normalizeBars(parseYahoo(result), req.intervalSec).filter((c) => c.time < req.end);
      const gap = candles.length ? candles[0].time - req.start : 0;
      const truncated = shortened || (gap > 30 * 86_400 && candles.length > 4000);
      return { candles, truncated, exhausted: false };
    },
    async getQuotes(symbols: string[]): Promise<Quote[]> {
      const quotes: Quote[] = [];
      const queue = symbols.slice();
      const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
        for (;;) {
          const symbol = queue.shift();
          if (!symbol) return;
          try {
            const quote = await fetchQuote(symbol);
            if (quote) quotes.push(quote);
          } catch {
            // Leave a hole; the caller keeps a stale quote if it has one.
          }
        }
      });
      await Promise.all(workers);
      return quotes;
    },
  };
}

async function fetchQuote(symbol: string): Promise<Quote | null> {
  const url = yahooChartUrl(symbol);
  url.searchParams.set("interval", "1d");
  url.searchParams.set("range", "5d");
  const json = await fetchJson(url);
  const meta = json?.chart?.result?.[0]?.meta;
  const price = num(meta?.regularMarketPrice);
  if (price == null) return null;
  return {
    symbol,
    price,
    previousClose: num(meta?.previousClose) ?? num(meta?.chartPreviousClose),
    time: num(meta?.regularMarketTime) ?? Math.floor(Date.now() / 1000),
  };
}

function parseYahoo(result: {
  timestamp?: number[];
  indicators?: { quote?: Array<Record<string, Array<number | null>>> };
}): Candle[] {
  const times = result.timestamp ?? [];
  const quote = result.indicators?.quote?.[0] ?? {};
  const candles: Candle[] = [];
  for (let i = 0; i < times.length; i++) {
    const open = quote.open?.[i];
    const high = quote.high?.[i];
    const low = quote.low?.[i];
    const close = quote.close?.[i];
    if (open == null || high == null || low == null || close == null) continue;
    const volume = quote.volume?.[i];
    candles.push({
      time: times[i],
      open,
      high,
      low,
      close,
      volume: volume == null || volume === 0 ? null : volume,
    });
  }
  return candles;
}

function yahooChartUrl(symbol: string): URL {
  const ticker = yahooTicker(symbol);
  if (!ticker) throw new ProviderError(`No Yahoo ticker for ${symbol}`);
  return new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}`);
}

async function fetchChart(
  symbol: string,
  interval: string,
  start: number,
  end: number,
): Promise<{ status: number; json: YahooChart | null }> {
  const url = yahooChartUrl(symbol);
  url.searchParams.set("interval", interval);
  url.searchParams.set("period1", String(Math.max(0, start)));
  url.searchParams.set("period2", String(end));
  const response = await fetch(url, {
    headers: { "user-agent": UA, accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (response.status === 400 || response.status === 422) return { status: response.status, json: null };
  if (!response.ok) {
    throw new ProviderError(`Yahoo HTTP ${response.status}`, response.status === 429 ? "rate_limit" : "upstream");
  }
  return { status: response.status, json: (await response.json()) as YahooChart };
}

async function fetchJson(url: URL): Promise<YahooChart> {
  const response = await fetch(url, {
    headers: { "user-agent": UA, accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new ProviderError(`Yahoo HTTP ${response.status}`, response.status === 429 ? "rate_limit" : "upstream");
  }
  return (await response.json()) as YahooChart;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

type YahooChart = {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      indicators?: { quote?: Array<Record<string, Array<number | null>>> };
      meta?: Record<string, unknown>;
    }>;
    error?: { description?: string };
  };
};
