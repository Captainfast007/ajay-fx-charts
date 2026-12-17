export type Direction = "up" | "down" | "either";
export type RepeatMode = "once" | "every";
export type Alignment = "utc-epoch" | "forex-day" | "forex-week";

export type Candle = {
  /** Bar open time, unix seconds. */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Null when the source has no volume (typical for spot FX). */
  volume: number | null;
};

export type Quote = {
  symbol: string;
  price: number;
  previousClose: number | null;
  time: number;
};

export type Alert = {
  id: number;
  symbol: string;
  price: number;
  direction: Direction;
  repeatMode: RepeatMode;
  enabled: boolean;
  lastPrice: number | null;
  createdAt: string;
  updatedAt: string;
};

export type AlertEvent = {
  id: number;
  alertId: number | null;
  symbol: string;
  direction: "up" | "down";
  level: number;
  price: number;
  previousPrice: number;
  firedAt: string;
  webhookStatus: string | null;
};

export type BodyRange = {
  min: number;
  max: number;
  up: string;
  down: string;
};

export type BodyHighlighterPrefs = {
  enabled: boolean;
  ranges: [BodyRange, BodyRange, BodyRange];
};

export type IndicatorPrefs = {
  sma: boolean;
  smaLength: number;
  ema: boolean;
  emaLength: number;
  rsi: boolean;
  rsiLength: number;
  body: BodyHighlighterPrefs;
};

export const DEFAULT_FAVOURITES = ["1m", "5m", "15m", "1h", "4h", "1D"];

/** TradingView palette: color.green, color.red, color.lime, color.maroon, color.teal, color.purple. */
export const DEFAULT_BODY_RANGES: [BodyRange, BodyRange, BodyRange] = [
  { min: 1, max: 49, up: "#4CAF50", down: "#FF5252" },
  { min: 50, max: 69, up: "#00E676", down: "#880E4F" },
  { min: 70, max: 100, up: "#00897B", down: "#9C27B0" },
];

export const DEFAULT_INDICATORS: IndicatorPrefs = {
  sma: false,
  smaLength: 20,
  ema: false,
  emaLength: 20,
  rsi: false,
  rsiLength: 14,
  body: { enabled: false, ranges: DEFAULT_BODY_RANGES },
};
