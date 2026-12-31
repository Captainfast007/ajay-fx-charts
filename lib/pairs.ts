/** Forex plus the index, metal, and crypto instruments the desk can chart. */

export const PAIRS = [
  "EURUSD",
  "GBPUSD",
  "AUDUSD",
  "NZDUSD",
  "USDJPY",
  "USDCHF",
  "USDCAD",
  "EURGBP",
  "EURJPY",
  "GBPJPY",
  "AUDJPY",
  "NZDJPY",
  "CHFJPY",
  "EURCHF",
  "GBPCHF",
  "AUDCHF",
  "NZDCHF",
  "EURAUD",
  "GBPAUD",
  "EURNZD",
  "GBPNZD",
  "AUDNZD",
] as const;

export type Pair = (typeof PAIRS)[number];

export const CATEGORIES = [
  { id: "forex", label: "Forex" },
  { id: "index", label: "US Indices" },
  { id: "metal", label: "Metals" },
  { id: "crypto", label: "Crypto" },
] as const;

export type InstrumentCategory = (typeof CATEGORIES)[number]["id"];

export type Instrument = {
  symbol: string;
  name: string;
  category: InstrumentCategory;
  digits: number;
  /** Yahoo Finance chart ticker. Forex uses the `=X` suffix. */
  yahoo: string;
  /**
   * Twelve Data symbol when that provider serves the instrument.
   * Null for indices, metals, and crypto: those are read from Yahoo.
   * Twelve Data Basic has forex and crypto bars, but no commodity bars and
   * no Nasdaq 100 / S&P 500 / Dow / Russell series. Crypto stays on Yahoo
   * as well so a free FX key is not spent on it.
   */
  twelve: string | null;
};

const FOREX: Instrument[] = PAIRS.map((symbol) => ({
  symbol,
  name: slash(symbol),
  category: "forex",
  digits: symbol.endsWith("JPY") ? 3 : 5,
  yahoo: `${symbol}=X`,
  twelve: slash(symbol),
}));

const MARKETS: Instrument[] = [
  { symbol: "US100", name: "Nasdaq 100", category: "index", digits: 2, yahoo: "NQ=F", twelve: null },
  { symbol: "US500", name: "S&P 500", category: "index", digits: 2, yahoo: "ES=F", twelve: null },
  { symbol: "US30", name: "Dow Jones", category: "index", digits: 2, yahoo: "YM=F", twelve: null },
  { symbol: "US2000", name: "Russell 2000", category: "index", digits: 2, yahoo: "RTY=F", twelve: null },
  { symbol: "XAUUSD", name: "Gold", category: "metal", digits: 2, yahoo: "GC=F", twelve: null },
  { symbol: "XAGUSD", name: "Silver", category: "metal", digits: 3, yahoo: "SI=F", twelve: null },
  { symbol: "XPTUSD", name: "Platinum", category: "metal", digits: 2, yahoo: "PL=F", twelve: null },
  { symbol: "BTCUSD", name: "Bitcoin", category: "crypto", digits: 2, yahoo: "BTC-USD", twelve: null },
  { symbol: "ETHUSD", name: "Ethereum", category: "crypto", digits: 2, yahoo: "ETH-USD", twelve: null },
];

export const INSTRUMENTS: readonly Instrument[] = [...FOREX, ...MARKETS];

export const SYMBOLS: readonly string[] = INSTRUMENTS.map((instrument) => instrument.symbol);

const BY_SYMBOL = new Map(INSTRUMENTS.map((instrument) => [instrument.symbol, instrument]));

export function getInstrument(symbol: string): Instrument | undefined {
  return BY_SYMBOL.get(symbol);
}

export function normalizePair(input: string): string | null {
  const symbol = input.trim().toUpperCase().replaceAll("/", "").replaceAll("-", "");
  return BY_SYMBOL.has(symbol) ? symbol : null;
}

export function formatPair(symbol: string): string {
  const instrument = BY_SYMBOL.get(symbol);
  if (!instrument) return symbol.length === 6 ? slash(symbol) : symbol;
  if (instrument.category === "index") return instrument.symbol;
  return slash(instrument.symbol);
}

export function symbolOptionLabel(symbol: string): string {
  const instrument = BY_SYMBOL.get(symbol);
  const label = formatPair(symbol);
  if (!instrument || instrument.category === "forex") return label;
  return `${label} · ${instrument.name}`;
}

export function priceDigits(symbol: string): number {
  return BY_SYMBOL.get(symbol)?.digits ?? (symbol.endsWith("JPY") ? 3 : 5);
}

/** Smallest price step shown on the chart scale. */
export function priceMinMove(symbol: string): number {
  const digits = priceDigits(symbol);
  return Number((10 ** -digits).toFixed(digits));
}

export function formatPrice(symbol: string, price: number): string {
  return price.toFixed(priceDigits(symbol));
}

export function yahooTicker(symbol: string): string | null {
  return BY_SYMBOL.get(symbol)?.yahoo ?? null;
}

export function twelveSymbol(symbol: string): string | null {
  return BY_SYMBOL.get(symbol)?.twelve ?? null;
}

function slash(symbol: string): string {
  return `${symbol.slice(0, 3)}/${symbol.slice(3)}`;
}
