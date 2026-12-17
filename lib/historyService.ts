import { aggregateCandles } from "@/lib/aggregate";
import type { Store } from "@/lib/db/types";
import { bucketPaddingSec, planHistory } from "@/lib/historyPlan";
import { formatInterval, resolutionPlan, type Interval } from "@/lib/intervals";
import { ProviderError, type MarketDataProvider } from "@/lib/providers/types";
import type { Alignment, Candle } from "@/lib/types";

const DAY = 86_400;
const TIP_TTL_MS = 30_000;

export type ChartPage = {
  symbol: string;
  interval: string;
  provider: string;
  source: "native" | "aggregated";
  baseInterval: string;
  alignment: Alignment;
  candles: Candle[];
  hasMore: boolean;
  warning?: string;
};

export async function loadChartPage(args: {
  store: Store;
  provider: MarketDataProvider;
  symbol: string;
  interval: Interval;
  before?: number;
  now?: number;
  limit?: number;
}): Promise<ChartPage> {
  const nativeMinutes = args.provider.nativeMinutesFor?.(args.symbol) ?? args.provider.nativeMinutes;
  const resolution = resolutionPlan(args.interval, nativeMinutes);
  if (!resolution) {
    throw new ProviderError(
      `${formatInterval(args.interval)} cannot be built from ${args.provider.id}. It needs a smaller native bar that divides it.`,
      "config",
    );
  }
  const now = args.now ?? Math.floor(Date.now() / 1000);
  const plan = planHistory(args.interval, { before: args.before, now, limit: args.limit });
  const padding = bucketPaddingSec(args.interval);
  const fetchStart = plan.start - padding;
  const warning = await ensureBase({
    store: args.store,
    provider: args.provider,
    symbol: args.symbol,
    intervalSec: resolution.baseSec,
    fetchStart,
    end: plan.end,
    maxPages: plan.maxPages,
    now,
  });
  const coverage = await args.store.getCoverage(args.provider.id, args.symbol, resolution.baseSec);
  const base = await args.store.readCandles(
    args.provider.id,
    args.symbol,
    resolution.baseSec,
    fetchStart,
    plan.end,
  );
  const page = pageFromBase({
    base,
    interval: args.interval,
    endExclusive: plan.end,
    limit: plan.limit,
    exhausted: coverage.ended,
  });
  const baseMinutes = resolution.baseSec / 60;
  const oldest = page.candles[0]?.time;
  const moreCached =
    coverage.fetchedBefore != null && oldest != null && coverage.fetchedBefore < oldest - resolution.baseSec;
  return {
    symbol: args.symbol,
    interval: formatInterval(args.interval),
    provider: args.provider.id,
    source: resolution.aggregate ? "aggregated" : "native",
    baseInterval: baseMinutes >= 60 && baseMinutes % 60 === 0 ? `${baseMinutes / 60}h` : `${baseMinutes}m`,
    alignment: resolution.aggregate ? resolution.alignment : "utc-epoch",
    candles: page.candles,
    hasMore: page.hasMore || moreCached,
    warning,
  };
}

/**
 * Slice aggregated candles for one chart page.
 * The oldest bucket is dropped when it starts before the base data we hold and
 * more history may exist, so a later page can complete that bar instead of
 * leaving a partial OHLC in place.
 */
export function pageFromBase(input: {
  base: Candle[];
  interval: Interval;
  endExclusive: number;
  limit: number;
  exhausted: boolean;
}): { candles: Candle[]; hasMore: boolean } {
  const baseIn = input.base
    .filter((candle) => candle.time < input.endExclusive)
    .sort((a, b) => a.time - b.time);
  if (baseIn.length === 0) return { candles: [], hasMore: !input.exhausted };
  const aggregated = aggregateCandles(baseIn, input.interval).candles.filter((candle) => candle.time < input.endExclusive);
  let rows = aggregated;
  let hasMore = !input.exhausted;
  if (!input.exhausted && rows.length > 1) {
    const oldestBase = baseIn[0].time;
    if (oldestBase > rows[0].time) {
      rows = rows.slice(1);
      hasMore = true;
    }
  }
  if (rows.length > input.limit) {
    rows = rows.slice(rows.length - input.limit);
    hasMore = true;
  }
  return { candles: rows, hasMore };
}

async function ensureBase(args: {
  store: Store;
  provider: MarketDataProvider;
  symbol: string;
  intervalSec: number;
  fetchStart: number;
  end: number;
  maxPages: number;
  now: number;
}): Promise<string | undefined> {
  const coverage = await args.store.getCoverage(args.provider.id, args.symbol, args.intervalSec);
  let warning: string | undefined;
  const wantsTip = args.end > args.now - args.intervalSec * 2;
  if (coverage.earliest != null && wantsTip && Date.now() - coverage.tipFetchedAt > TIP_TTL_MS) {
    try {
      const tipStart = Math.max(args.fetchStart, args.now - Math.max(args.intervalSec * 300, 6 * 3600));
      const page = await args.provider.getCandles({
        symbol: args.symbol,
        intervalSec: args.intervalSec,
        start: tipStart,
        end: args.end,
        maxBars: 5000,
      });
      const fresh = page.candles.filter((candle) => candle.time < args.end);
      await args.store.upsertCandles(args.provider.id, args.symbol, args.intervalSec, fresh);
      if (fresh.length) {
        const oldest = fresh[0].time;
        if (coverage.earliest == null || oldest < coverage.earliest) coverage.earliest = oldest;
      }
      coverage.tipFetchedAt = Date.now();
    } catch (error) {
      warning = error instanceof Error ? error.message : "Quote refresh failed";
    }
  }

  let pages = 0;
  while (
    pages < args.maxPages &&
    !coverage.ended &&
    (coverage.fetchedBefore == null || coverage.fetchedBefore > args.fetchStart)
  ) {
    pages += 1;
    const pageEnd = coverage.fetchedBefore ?? args.end;
    let fetched;
    try {
      fetched = await fetchPage(args, args.fetchStart, pageEnd);
    } catch (error) {
      if (error instanceof ProviderError && error.code === "rate_limit") {
        warning = error.message;
        break;
      }
      if (coverage.fetchedBefore == null && coverage.earliest == null) throw error;
      warning = error instanceof Error ? error.message : "History fetch failed";
      break;
    }
    let fresh = fetched.candles.filter((candle) => candle.time < pageEnd);
    if (fresh.length === 0 && !fetched.exhausted && pageEnd - args.fetchStart < 5 * DAY) {
      try {
        const probeEnd = pageEnd;
        const probeStart = Math.min(args.fetchStart, probeEnd - 5 * DAY);
        const probe = await fetchPage(args, probeStart, probeEnd);
        fresh = probe.candles.filter((candle) => candle.time < probeEnd);
        fetched = probe;
      } catch (error) {
        if (error instanceof ProviderError && error.code === "rate_limit") {
          warning = error.message;
          break;
        }
        fresh = [];
      }
    }
    if (fresh.length === 0) {
      coverage.ended = true;
      coverage.fetchedBefore = args.fetchStart;
      break;
    }
    fresh.sort((a, b) => a.time - b.time);
    const oldest = fresh[0].time;
    if (coverage.fetchedBefore != null && oldest >= coverage.fetchedBefore) {
      coverage.ended = true;
      break;
    }
    await args.store.upsertCandles(args.provider.id, args.symbol, args.intervalSec, fresh);
    coverage.earliest = coverage.earliest == null ? oldest : Math.min(coverage.earliest, oldest);
    if (fetched.exhausted) {
      coverage.ended = true;
      coverage.fetchedBefore = oldest;
      break;
    }
    if (fetched.truncated) {
      coverage.fetchedBefore = oldest;
      continue;
    }
    coverage.fetchedBefore = args.fetchStart;
    break;
  }

  if (wantsTip) coverage.tipFetchedAt = Date.now();
  await args.store.saveCoverage(args.provider.id, args.symbol, args.intervalSec, coverage);
  return warning;
}

function fetchPage(
  args: { provider: MarketDataProvider; symbol: string; intervalSec: number },
  start: number,
  end: number,
) {
  return args.provider.getCandles({
    symbol: args.symbol,
    intervalSec: args.intervalSec,
    start,
    end,
    maxBars: 5000,
  });
}
