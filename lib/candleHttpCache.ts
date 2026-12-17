/** Latest chart window is briefly cached. A `before=` page is closed history and can sit longer. */
export function candleCacheTtlMs(before: number | undefined): number {
  return before == null ? 45_000 : 6 * 60 * 60 * 1000;
}

/** Private so a shared cache never serves one trader's response to another. */
export function candleCacheControl(before: number | undefined): string {
  if (before == null) return "private, max-age=30";
  return "private, max-age=3600";
}

type Slot<T> = { expires: number; body: T };

const globalCache = globalThis as unknown as { __fxCandleHttp?: Map<string, Slot<unknown>> };

function store(): Map<string, Slot<unknown>> {
  globalCache.__fxCandleHttp ??= new Map();
  return globalCache.__fxCandleHttp;
}

export function candleHttpKey(symbol: string, interval: string, before: number | undefined, limit: number | undefined): string {
  return `${symbol}|${interval}|${before ?? ""}|${limit ?? ""}`;
}

export function readCandleHttpCache<T>(key: string, now = Date.now()): T | undefined {
  const slot = store().get(key);
  if (!slot) return undefined;
  if (slot.expires <= now) {
    store().delete(key);
    return undefined;
  }
  store().delete(key);
  store().set(key, slot);
  return slot.body as T;
}

export function writeCandleHttpCache<T>(key: string, body: T, ttlMs: number, now = Date.now()): void {
  const map = store();
  map.set(key, { expires: now + ttlMs, body });
  while (map.size > 80) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}
