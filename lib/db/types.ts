import type { Drawing, DrawingInput } from "@/lib/drawings/model";
import type { CustomIndicator, CustomIndicatorUpsert } from "@/lib/indicators/types";
import type { Alert, AlertEvent, Candle, Direction, RepeatMode } from "@/lib/types";
import type { DeleteWatchlistResult, Watchlist } from "@/lib/watchlists";

export type Coverage = {
  /** Oldest candle stored. */
  earliest: number | null;
  /** The range back to this time has been requested. Null if nothing has been fetched. */
  fetchedBefore: number | null;
  ended: boolean;
  tipFetchedAt: number;
};

export type NewAlert = {
  symbol: string;
  price: number;
  direction: Direction;
  repeatMode: RepeatMode;
};

export type AlertPatch = {
  price?: number;
  direction?: Direction;
  repeatMode?: RepeatMode;
  enabled?: boolean;
};

export type Cross = "up" | "down" | null;

export type PushDevice = {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string;
};

export type PushDeviceInput = {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
};

export interface Store {
  listAlerts(): Promise<Alert[]>;
  listEnabledAlerts(): Promise<Alert[]>;
  createAlert(input: NewAlert): Promise<Alert>;
  updateAlert(id: number, patch: AlertPatch): Promise<Alert | null>;
  deleteAlert(id: number): Promise<boolean>;
  listEvents(since: string | null, limit: number): Promise<AlertEvent[]>;
  commitTick(
    id: number,
    price: number,
    classify: (previous: number, current: number, level: number, direction: Direction) => Cross,
  ): Promise<AlertEvent | null>;
  setEventWebhook(id: number, status: string): Promise<void>;
  getSetting(key: string): Promise<string | null>;
  setSetting(key: string, value: string): Promise<void>;
  readCandles(provider: string, symbol: string, intervalSec: number, start: number, end: number): Promise<Candle[]>;
  upsertCandles(provider: string, symbol: string, intervalSec: number, candles: Candle[]): Promise<void>;
  getCoverage(provider: string, symbol: string, intervalSec: number): Promise<Coverage>;
  saveCoverage(provider: string, symbol: string, intervalSec: number, coverage: Coverage): Promise<void>;
  listPushDevices(): Promise<PushDevice[]>;
  savePushDevice(input: PushDeviceInput): Promise<PushDevice>;
  deletePushDevice(id: number): Promise<boolean>;
  deletePushDeviceByEndpoint(endpoint: string): Promise<void>;
  listDrawings(symbol: string): Promise<Drawing[]>;
  createDrawing(input: DrawingInput): Promise<Drawing>;
  updateDrawing(id: number, patch: Partial<Omit<DrawingInput, "symbol" | "kind">>): Promise<Drawing | null>;
  deleteDrawing(id: number): Promise<boolean>;
  deleteDrawingsForSymbol(symbol: string): Promise<number>;
  listWatchlists(): Promise<Watchlist[]>;
  createWatchlist(name: string, symbols: string[]): Promise<Watchlist | "full">;
  renameWatchlist(id: number, name: string): Promise<Watchlist | null>;
  duplicateWatchlist(id: number, name: string): Promise<Watchlist | "missing" | "full">;
  setWatchlistSymbols(id: number, symbols: string[]): Promise<Watchlist | null>;
  deleteWatchlist(id: number): Promise<DeleteWatchlistResult>;
  listCustomIndicators(): Promise<CustomIndicator[]>;
  getCustomIndicator(id: number): Promise<CustomIndicator | null>;
  /** Creates when `id` is absent; updates the given fields when present (null if the id is missing). */
  upsertCustomIndicator(input: CustomIndicatorUpsert): Promise<CustomIndicator | null>;
  deleteCustomIndicator(id: number): Promise<boolean>;
}

