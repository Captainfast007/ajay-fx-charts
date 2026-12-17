import { routeMarketData } from "@/lib/providers/route";
import { createTwelveDataProvider } from "@/lib/providers/twelvedata";
import { createYahooProvider } from "@/lib/providers/yahoo";
import { ProviderError, type MarketDataProvider } from "@/lib/providers/types";

/**
 * One provider interface for the desk.
 * Forex follows DATA_PROVIDER. Indices, metals, and crypto stay on Yahoo,
 * which is the feed that actually has those bars without a paid plan.
 * An NSE provider can implement MarketDataProvider later and be selected by symbol.
 */
export function getProvider(): MarketDataProvider {
  const choice = (process.env.DATA_PROVIDER || "auto").toLowerCase();
  const key = process.env.TWELVE_DATA_API_KEY?.trim();
  const yahoo = createYahooProvider();
  if (choice === "yahoo") return yahoo;
  if (choice === "twelvedata") {
    if (!key) {
      throw new ProviderError(
        "DATA_PROVIDER=twelvedata but TWELVE_DATA_API_KEY is empty. Create a free key at https://twelvedata.com/register.",
        "config",
      );
    }
    return routeMarketData(createTwelveDataProvider(key), yahoo);
  }
  if (key) return routeMarketData(createTwelveDataProvider(key), yahoo);
  return yahoo;
}
