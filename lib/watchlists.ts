import { SYMBOLS, normalizePair } from "@/lib/pairs";

/** The list created from the old fixed pair list. */
export const DEFAULT_WATCHLIST_NAME = "Watchlist";

export const MAX_WATCHLISTS = 20;
export const MAX_WATCHLIST_NAME = 40;

/** Serialises watchlist seed and mutations across Postgres connections. */
export const WATCHLIST_ADVISORY_LOCK = 842015;

export type Watchlist = {
  id: number;
  name: string;
  symbols: string[];
};

export type DeleteWatchlistResult = "ok" | "missing" | "last";

export function cleanWatchlistName(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const name = input.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > MAX_WATCHLIST_NAME) return null;
  return name;
}

/** Keeps the first occurrence of each known symbol. Rejects anything else. */
export function cleanWatchlistSymbols(input: unknown): string[] | null {
  if (!Array.isArray(input)) return null;
  const symbols: string[] = [];
  const seen = new Set<string>();
  for (const item of input) {
    if (typeof item !== "string") return null;
    const symbol = normalizePair(item);
    if (!symbol) return null;
    if (seen.has(symbol)) continue;
    seen.add(symbol);
    symbols.push(symbol);
  }
  return symbols;
}

/** "Majors" → "Majors copy", then "Majors copy 2", staying within the name limit. */
export function duplicateWatchlistName(name: string, taken: string[]): string {
  const used = new Set(taken.map((item) => item.toLowerCase()));
  const stripped = name.replace(/ copy(?: \d+)?$/i, "").trim();
  const root = stripped || name.trim();
  const first = clipName(`${root} copy`);
  if (!used.has(first.toLowerCase())) return first;
  for (let n = 2; n < 100; n += 1) {
    const candidate = clipName(`${root} copy ${n}`);
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  return first;
}

function clipName(name: string): string {
  return name.length <= MAX_WATCHLIST_NAME ? name : name.slice(0, MAX_WATCHLIST_NAME).trim();
}

export const DEFAULT_WATCHLIST_SYMBOLS: readonly string[] = SYMBOLS;
