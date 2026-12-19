// Pure helpers that map custom indicator outputs onto chart data (M4A).
// No DOM and no lightweight-charts imports, so vitest can run them in node.

import type { Candle } from "@/lib/types";
import type { CustomIndicator, CustomMarker, CustomOutput, CustomPane } from "./types";

export const PREVIEW_KEY = "preview";

export type ActiveIndicator = { key: string; indicator: CustomIndicator };

/** One executed indicator. `times[i]` is the candle time that output value i belongs to
 *  (snapshot of the candles the run used, so late results never misalign after history is prepended). */
export type RenderItem = { key: string; indicator: CustomIndicator; output: CustomOutput; times: number[] };

export type ZoneShape = {
  startTime: number;
  endTime: number;
  top: number;
  bottom: number;
  fillColor: string;
  borderColor?: string;
  label?: string;
  extendRight: boolean;
};

export type FillShape = { a: (number | null)[]; b: (number | null)[]; color: string };

/** Everything the zones/background primitive draws for one indicator. */
export type OverlayLayer = {
  times: number[];
  zones: ZoneShape[];
  bg: (string | null)[] | null;
  fills: FillShape[];
};

/** Enabled saved indicators (in order), then the preview last. A saved indicator with the same id as the
 *  preview is skipped, so "Test on Chart" of an edited indicator replaces it instead of drawing twice. */
export function activeIndicators(saved: CustomIndicator[] | undefined, preview: CustomIndicator | null | undefined): ActiveIndicator[] {
  const out: ActiveIndicator[] = [];
  for (const indicator of saved ?? []) {
    if (!indicator.enabled) continue;
    if (preview && preview.id === indicator.id) continue;
    out.push({ key: String(indicator.id), indicator });
  }
  if (preview) out.push({ key: PREVIEW_KEY, indicator: preview });
  return out;
}

/** Stable signature of everything that changes what a run produces. */
export function itemsSignature(items: ActiveIndicator[]): string {
  return JSON.stringify(items.map(({ key, indicator: i }) => [key, i.code, i.values ?? {}, i.overlay]));
}

/** Cheap signature that changes on new bars, live updates of the last bar, and prepended history. */
export function candlesSignature(candles: Candle[]): string {
  const n = candles.length;
  if (!n) return "0";
  const f = candles[0];
  const l = candles[n - 1];
  return `${n}:${f.time}:${l.time}:${l.open}:${l.high}:${l.low}:${l.close}:${l.volume ?? ""}`;
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Whitespace `{ time }` for missing values. */
export function toLineData(times: number[], values: (number | null)[]): { time: number; value?: number }[] {
  return times.map((time, i) => {
    const value = values[i];
    return finite(value) ? { time, value } : { time };
  });
}

export function toHistogramData(
  times: number[],
  values: { value: number | null; color?: string }[],
): { time: number; value?: number; color?: string }[] {
  return times.map((time, i) => {
    const item = values[i];
    if (!item || !finite(item.value)) return { time };
    return item.color ? { time, value: item.value, color: item.color } : { time, value: item.value };
  });
}

export function paneOf(overlay: boolean, pane: CustomPane | undefined): CustomPane {
  return pane ?? (overlay ? "main" : "sub");
}

export type ChartMarker = Pick<CustomMarker, "position" | "shape" | "color" | "text"> & { time: number };

/** Markers of every indicator, index -> candle time, sorted by time. Out-of-range indexes are dropped. */
export function buildMarkers(items: RenderItem[]): ChartMarker[] {
  const out: ChartMarker[] = [];
  for (const item of items) {
    for (const marker of item.output.markers ?? []) {
      const index = Math.trunc(marker.index);
      const time = item.times[index];
      if (!finite(marker.index) || time == null) continue;
      out.push({ time, position: marker.position, shape: marker.shape, color: marker.color, text: marker.text });
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

/** time -> colour. Later items win (saved in order, preview last). Null when nothing colours a bar. */
export function mergeBarColors(items: RenderItem[]): Map<number, string> | null {
  let map: Map<number, string> | null = null;
  for (const item of items) {
    const colors = item.output.barColors;
    if (!colors) continue;
    for (let i = 0; i < colors.length && i < item.times.length; i++) {
      const color = colors[i];
      if (typeof color !== "string" || !color) continue;
      if (!map) map = new Map();
      map.set(item.times[i], color);
    }
  }
  return map;
}

/** Zones, bgColors and fills of one run, converted to candle times. Null when there is nothing to draw. */
export function buildOverlayLayer(times: number[], output: CustomOutput): OverlayLayer | null {
  if (!times.length) return null;
  const last = times.length - 1;
  const clamp = (index: number) => Math.min(last, Math.max(0, Math.trunc(index)));
  const zones: ZoneShape[] = [];
  for (const zone of output.zones ?? []) {
    if (!finite(zone.startIndex) || !finite(zone.endIndex) || !finite(zone.top) || !finite(zone.bottom)) continue;
    const a = clamp(Math.min(zone.startIndex, zone.endIndex));
    const b = clamp(Math.max(zone.startIndex, zone.endIndex));
    zones.push({
      startTime: times[a],
      endTime: times[b],
      top: zone.top,
      bottom: zone.bottom,
      fillColor: zone.fillColor,
      borderColor: zone.borderColor,
      label: zone.label,
      extendRight: zone.extendRight === true,
    });
  }
  const bg = output.bgColors && output.bgColors.some((c) => typeof c === "string" && c) ? output.bgColors : null;
  const fills: FillShape[] = [];
  for (const fill of output.fills ?? []) {
    const a = output.lines?.find((line) => line.name === fill.lineA);
    const b = output.lines?.find((line) => line.name === fill.lineB);
    if (!a || !b) continue;
    fills.push({ a: a.values, b: b.values, color: fill.color });
  }
  if (!zones.length && !bg && !fills.length) return null;
  return { times, zones, bg, fills };
}

/** First index in `times` (ascending) that is >= value. */
export function lowerBound(times: number[], value: number): number {
  let lo = 0;
  let hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Indicator keys that need their own sub-pane, in render order. */
export function subPaneKeys(items: RenderItem[]): string[] {
  const keys: string[] = [];
  for (const item of items) {
    const { overlay } = item.indicator;
    const o = item.output;
    const needs =
      (o.lines ?? []).some((l) => paneOf(overlay, l.pane) === "sub") ||
      (o.histograms ?? []).some((h) => paneOf(overlay, h.pane) === "sub") ||
      (o.hlines ?? []).some((h) => paneOf(overlay, h.pane) === "sub");
    if (needs) keys.push(item.key);
  }
  return keys;
}
