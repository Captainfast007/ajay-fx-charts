import { getInstrument } from "@/lib/pairs";
import type { MarketDataProvider } from "@/lib/providers/types";
import type { Quote } from "@/lib/types";

/**
 * Indices, metals, and crypto always use Yahoo, including when forex is on
 * Twelve Data. Basic has no commodity bars and does not list the US indices.
 */
export function usesYahooFeed(symbol: string, primaryId: string): boolean {
  if (primaryId === "yahoo") return true;
  return getInstrument(symbol)?.category !== "forex";
}

export function routeMarketData(primary: MarketDataProvider, yahoo: MarketDataProvider): MarketDataProvider {
  if (primary.id === "yahoo") return primary;
  return {
    id: primary.id,
    nativeMinutes: primary.nativeMinutes,
    nativeMinutesFor(symbol: string) {
      return usesYahooFeed(symbol, primary.id) ? yahoo.nativeMinutes : primary.nativeMinutes;
    },
    getCandles(req) {
      const feed = usesYahooFeed(req.symbol, primary.id) ? yahoo : primary;
      return feed.getCandles(req);
    },
    async getQuotes(symbols: string[]): Promise<Quote[]> {
      const yahooSymbols = symbols.filter((symbol) => usesYahooFeed(symbol, primary.id));
      const primarySymbols = symbols.filter((symbol) => !usesYahooFeed(symbol, primary.id));
      const errors: unknown[] = [];
      const [fromPrimary, fromYahoo] = await Promise.all([
        primarySymbols.length
          ? primary.getQuotes(primarySymbols).catch((error: unknown) => {
              errors.push(error);
              return [] as Quote[];
            })
          : Promise.resolve([] as Quote[]),
        yahooSymbols.length
          ? yahoo.getQuotes(yahooSymbols).catch((error: unknown) => {
              errors.push(error);
              return [] as Quote[];
            })
          : Promise.resolve([] as Quote[]),
      ]);
      const quotes = [...fromPrimary, ...fromYahoo];
      if (quotes.length === 0 && errors[0]) throw errors[0];
      return quotes;
    },
  };
}
