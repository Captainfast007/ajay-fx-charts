import { getProvider } from "@/lib/providers";
import { ProviderError } from "@/lib/providers/types";
import type { Quote } from "@/lib/types";

const TTL_MS = 30_000;
const cache = new Map<string, { at: number; quote: Quote }>();

export async function getQuotes(symbols: string[]): Promise<{ quotes: Quote[]; warning?: string }> {
  const provider = getProvider();
  const now = Date.now();
  const needed: string[] = [];
  const found = new Map<string, Quote>();
  for (const symbol of symbols) {
    const hit = cache.get(`${provider.id}:${symbol}`);
    if (hit && now - hit.at < TTL_MS) found.set(symbol, hit.quote);
    else needed.push(symbol);
  }
  let warning: string | undefined;
  if (needed.length) {
    try {
      const fresh = await provider.getQuotes(needed);
      for (const quote of fresh) {
        cache.set(`${provider.id}:${quote.symbol}`, { at: now, quote });
        found.set(quote.symbol, quote);
      }
    } catch (error) {
      warning = error instanceof ProviderError ? error.message : "Quote fetch failed";
    }
    for (const symbol of needed) {
      if (!found.has(symbol)) {
        const stale = cache.get(`${provider.id}:${symbol}`);
        if (stale) found.set(symbol, stale.quote);
      }
    }
  }
  return { quotes: symbols.flatMap((symbol) => found.get(symbol) ?? []), warning };
}
