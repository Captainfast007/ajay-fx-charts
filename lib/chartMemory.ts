import { Lru } from "@/lib/lru";
import type { Alignment, Candle, Quote } from "@/lib/types";

export const CHART_CACHE_LIMIT = 30;

export type ChartSnapshot = {
  candles: Candle[];
  hasMore: boolean;
  provider: string;
  alignment: Alignment;
  source: string;
  baseInterval: string;
  updatedAt: number;
};

const charts = new Lru<ChartSnapshot>(CHART_CACHE_LIMIT);
const quotes = new Map<string, Quote>();

export function chartKey(symbol: string, interval: string): string {
  return `${symbol}|${interval}`;
}

export function recallChart(key: string): ChartSnapshot | undefined {
  return charts.get(key);
}

export function rememberChart(key: string, snapshot: ChartSnapshot): void {
  const evicted = charts.set(key, snapshot);
  void persist(key, snapshot);
  if (evicted) void forget(evicted);
}

export function recallQuotes(): Quote[] {
  return [...quotes.values()];
}

export function rememberQuotes(next: Quote[]): void {
  for (const quote of next) quotes.set(quote.symbol, quote);
  void persist("quotes", recallQuotes());
}

export async function recallChartPersistent(key: string): Promise<ChartSnapshot | undefined> {
  const memory = recallChart(key);
  if (memory) return memory;
  const stored = await idbGet<ChartSnapshot>(key);
  if (!stored?.candles?.length) return undefined;
  rememberChart(key, stored);
  return stored;
}

export async function recallQuotesPersistent(): Promise<Quote[]> {
  if (quotes.size > 0) return recallQuotes();
  const stored = await idbGet<Quote[]>("quotes");
  if (!stored?.length) return [];
  rememberQuotes(stored);
  return stored;
}

const DB_NAME = "ajay-fx";
const DB_STORE = "kv";

function idb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(DB_STORE)) request.result.createObjectStore(DB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

async function persist(key: string, value: unknown): Promise<void> {
  const db = await idb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

async function forget(key: string): Promise<void> {
  const db = await idb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await idb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    const tx = db.transaction(DB_STORE, "readonly");
    const request = tx.objectStore(DB_STORE).get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => resolve(undefined);
  });
}
