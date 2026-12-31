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

export type ProximalType = "preferred" | "wider";

export type JeremyZonePrefs = {
  enabled: boolean;
  /** Preferred = base body (Jeremy 4H). Wider = base wick (Jeremy Daily). */
  proximalType: ProximalType;
  /** Base candle: body <= this percent of high-low. */
  baseBodyMax: number;
  minBase: number;
  maxBase: number;
  /** Single-candle explosive leg-out: body >= this percent of high-low. */
  legBodyMin: number;
  allowTwoCandle: boolean;
  compareBase: boolean;
  /** Leg-out range must be >= this multiple of the average base-candle range. */
  baseMult: number;
  /** Cap on how many base candles, counting back from the leg-out, enter that average. */
  maxAvgBaseBars: number;
  highlightExplosive: boolean;
  require3R: boolean;
  departureR: number;
  showFreshOnly: boolean;
  nDemand: number;
  nSupply: number;
};

export type HurstPrefs = {
  enabled: boolean;
  lookback: number;
  smoothing: number;
  upper: number;
  lower: number;
  emaCheck: boolean;
};

export type IndicatorPrefs = {
  sma: boolean;
  smaLength: number;
  ema: boolean;
  emaLength: number;
  rsi: boolean;
  rsiLength: number;
  body: BodyHighlighterPrefs;
  zones: JeremyZonePrefs;
  hurst: HurstPrefs;
};

export const DEFAULT_FAVOURITES = ["1m", "5m", "15m", "1h", "4h", "1D"];

/** TradingView palette: color.green, color.red, color.lime, color.maroon, color.teal, color.purple. */
export const DEFAULT_BODY_RANGES: [BodyRange, BodyRange, BodyRange] = [
  { min: 1, max: 49, up: "#4CAF50", down: "#FF5252" },
  { min: 50, max: 69, up: "#00E676", down: "#880E4F" },
  { min: 70, max: 100, up: "#00897B", down: "#9C27B0" },
];

export const DEFAULT_JEREMY_ZONES: JeremyZonePrefs = {
  enabled: false,
  proximalType: "preferred",
  baseBodyMax: 50,
  minBase: 1,
  maxBase: 8,
  legBodyMin: 70,
  allowTwoCandle: false,
  compareBase: true,
  baseMult: 2,
  maxAvgBaseBars: 4,
  highlightExplosive: true,
  require3R: true,
  departureR: 3,
  showFreshOnly: true,
  nDemand: 5,
  nSupply: 5,
};

export const DEFAULT_HURST: HurstPrefs = {
  enabled: false,
  lookback: 200,
  smoothing: 1,
  upper: 0.55,
  lower: 0.45,
  emaCheck: true,
};

export const DEFAULT_INDICATORS: IndicatorPrefs = {
  sma: false,
  smaLength: 20,
  ema: false,
  emaLength: 20,
  rsi: false,
  rsiLength: 14,
  body: { enabled: false, ranges: DEFAULT_BODY_RANGES },
  zones: DEFAULT_JEREMY_ZONES,
  hurst: DEFAULT_HURST,
};
