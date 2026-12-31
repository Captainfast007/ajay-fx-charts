// Applies executed custom indicators to a lightweight-charts instance (M4A).
// Series, price lines, panes, markers and the zones primitive are diffed by
// indicator key + output kind + output name, so live ticks only call setData.

import {
  HistogramSeries,
  LineSeries,
  LineStyle,
  LineType,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { CustomZonesPrimitive } from "./customZonesPrimitive";
import {
  buildMarkers,
  buildOverlayLayer,
  paneOf,
  subPaneKeys,
  toHistogramData,
  toLineData,
  type OverlayLayer,
  type RenderItem,
} from "./customMapping";
import type { CustomHLine, LineStyleName } from "./types";

type CustomSeries = ISeriesApi<"Line", Time> | ISeriesApi<"Histogram", Time>;
type SeriesEntry = { series: CustomSeries; key: string };
type HLineEntry = { sig: string; items: { owner: ISeriesApi<SeriesType, Time>; line: IPriceLine }[] };

/** Per-chart state. Created fresh whenever the chart is created, so a recreated chart starts clean. */
export type CustomState = {
  series: Map<string, SeriesEntry>;
  hlines: Map<string, HLineEntry>;
  markers: ISeriesMarkersPluginApi<Time> | null;
  zones: CustomZonesPrimitive | null;
  zonesAttached: boolean;
  mainStretch: number | null;
};

export function createCustomState(): CustomState {
  return { series: new Map(), hlines: new Map(), markers: null, zones: null, zonesAttached: false, mainStretch: null };
}

export function lineStyleOf(name: LineStyleName | undefined): LineStyle {
  return name === "dashed" ? LineStyle.Dashed : name === "dotted" ? LineStyle.Dotted : LineStyle.Solid;
}

type Spec = {
  id: string;
  key: string;
  kind: "line" | "hist";
  pane: "main" | "sub";
  options: Record<string, unknown>;
  data: { time: number; value?: number; color?: string }[];
};

const SUB_STRETCH = 3;

function buildSpecs(items: RenderItem[]): { specs: Spec[]; hlines: Map<string, { sub: boolean; list: CustomHLine[] }[]> } {
  const specs: Spec[] = [];
  const hlines = new Map<string, { sub: boolean; list: CustomHLine[] }[]>();
  for (const item of items) {
    const { key, output, times } = item;
    const { overlay } = item.indicator;
    const used = new Map<string, number>();
    const idFor = (kind: string, name: string) => {
      const base = `${key}|${kind}|${name}`;
      const n = used.get(base) ?? 0;
      used.set(base, n + 1);
      return n ? `${base}#${n}` : base;
    };
    for (const line of output.lines ?? []) {
      const pane = paneOf(overlay, line.pane);
      specs.push({
        id: idFor("line", line.name),
        key,
        kind: "line",
        pane,
        options: {
          color: line.color,
          lineWidth: line.lineWidth ?? 2,
          lineStyle: lineStyleOf(line.lineStyle),
          lineType: line.lineType === "step" ? LineType.WithSteps : LineType.Simple,
          pointMarkersVisible: line.pointsVisible === true,
          priceLineVisible: false,
          lastValueVisible: pane === "sub",
          title: pane === "sub" ? line.name : "",
          priceFormat: adaptiveFormat,
        },
        data: toLineData(times, line.values),
      });
    }
    for (const hist of output.histograms ?? []) {
      const pane = paneOf(overlay, hist.pane);
      specs.push({
        id: idFor("hist", hist.name),
        key,
        kind: "hist",
        pane,
        options: {
          color: hist.color ?? "#787b86",
          priceLineVisible: false,
          lastValueVisible: pane === "sub",
          priceFormat: adaptiveFormat,
        },
        data: toHistogramData(times, hist.values),
      });
    }
    const groups = [] as { sub: boolean; list: CustomHLine[] }[];
    const main = (output.hlines ?? []).filter((h) => paneOf(overlay, h.pane) === "main");
    const sub = (output.hlines ?? []).filter((h) => paneOf(overlay, h.pane) === "sub");
    if (main.length) groups.push({ sub: false, list: main });
    if (sub.length) groups.push({ sub: true, list: sub });
    if (groups.length) hlines.set(key, groups);
  }
  // A sub-pane indicator with horizontal lines but no series of its own gets an invisible anchor series.
  for (const [key, groups] of hlines) {
    if (groups.some((g) => g.sub) && !specs.some((s) => s.key === key && s.pane === "sub")) {
      specs.push({
        id: `${key}|anchor`,
        key,
        kind: "line",
        pane: "sub",
        options: { color: "rgba(0,0,0,0)", priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: adaptiveFormat },
        data: [],
      });
    }
  }
  return { specs, hlines };
}

function dropLines(entry: HLineEntry) {
  for (const { owner, line } of entry.items) {
    try {
      owner.removePriceLine(line);
    } catch {
      // The owner series was removed together with its price lines.
    }
  }
}

/** Custom-series labels: enough decimals for tiny oscillators, few for prices. */
const adaptiveFormat = {
  type: "custom" as const,
  minMove: 0.00001,
  formatter: (price: number) => {
    const a = Math.abs(price);
    return price.toFixed(a >= 100 ? 2 : a >= 1 ? 3 : a >= 0.01 ? 5 : 6);
  },
};

function removeEmptyPanes(chart: IChartApi) {
  const panes = chart.panes();
  for (let i = panes.length - 1; i >= 1; i--) {
    if (panes[i].getSeries().length === 0) chart.removePane(i);
  }
}

/** Idempotent: safe to call on every results change. Never throws into the caller's render. */
export function syncCustom(
  state: CustomState,
  chart: IChartApi,
  candleSeries: ISeriesApi<"Candlestick", Time>,
  builtInSubPanes: boolean | number,
  items: RenderItem[],
): void {
  // Nothing requested and nothing drawn yet: leave the chart untouched.
  if (!items.length && !state.series.size && !state.hlines.size && !state.markers && !state.zones) return;
  const { specs, hlines } = buildSpecs(items);
  const extra = typeof builtInSubPanes === "number" ? builtInSubPanes : builtInSubPanes ? 1 : 0;
  const base = 1 + extra;
  const subKeys = subPaneKeys(items);
  for (const spec of specs) {
    if (spec.pane === "sub" && !subKeys.includes(spec.key)) subKeys.push(spec.key);
  }
  const paneIndexOf = (spec: Spec) => (spec.pane === "main" ? 0 : base + subKeys.indexOf(spec.key));

  // 1) Remove series that are gone (disabled, deleted, failed, renamed outputs).
  const wanted = new Set(specs.map((s) => s.id));
  for (const [id, entry] of state.series) {
    if (wanted.has(id)) continue;
    try {
      chart.removeSeries(entry.series);
    } catch {
      // Already removed with its chart.
    }
    state.series.delete(id);
  }
  for (const [key, entry] of state.hlines) {
    if (hlines.has(key)) continue;
    dropLines(entry);
    state.hlines.delete(key);
  }
  removeEmptyPanes(chart);

  // 2) Create / update series.
  for (const spec of specs) {
    const paneIndex = paneIndexOf(spec);
    const existing = state.series.get(spec.id);
    if (existing) {
      existing.series.applyOptions(spec.options as never);
      (existing.series as ISeriesApi<SeriesType, Time>).setData(spec.data as never);
      if (existing.series.getPane().paneIndex() !== paneIndex) existing.series.moveToPane(paneIndex);
      continue;
    }
    const created =
      spec.kind === "line"
        ? chart.addSeries(LineSeries, spec.options as never, paneIndex)
        : chart.addSeries(HistogramSeries, spec.options as never, paneIndex);
    (created as ISeriesApi<SeriesType, Time>).setData(spec.data.map((d) => ({ ...d, time: d.time as UTCTimestamp })) as never);
    state.series.set(spec.id, { series: created as CustomSeries, key: spec.key });
  }
  // Moves can empty and drop a pane, shifting later indexes: settle once more.
  removeEmptyPanes(chart);
  for (const spec of specs) {
    const entry = state.series.get(spec.id);
    const paneIndex = paneIndexOf(spec);
    if (entry && entry.series.getPane().paneIndex() !== paneIndex) entry.series.moveToPane(paneIndex);
  }
  removeEmptyPanes(chart);

  // 3) Horizontal lines.
  for (const item of items) {
    const groups = hlines.get(item.key);
    if (!groups) continue;
    const specOwner = specs.find((s) => s.key === item.key && s.pane === "sub");
    const ownerSeries = (sub: boolean): ISeriesApi<SeriesType, Time> | null =>
      sub ? ((specOwner ? state.series.get(specOwner.id)?.series : null) as ISeriesApi<SeriesType, Time> | null) : (candleSeries as ISeriesApi<SeriesType, Time>);
    // One entry per indicator; the sub-pane group and the main group are flattened with their owners.
    const flat = groups.flatMap((g) => g.list.map((h) => ({ h, sub: g.sub })));
    const sig = JSON.stringify([specOwner?.id ?? "", flat]);
    const current = state.hlines.get(item.key);
    if (current && current.sig === sig) continue;
    if (current) dropLines(current);
    const made: HLineEntry["items"] = [];
    for (const { h, sub } of flat) {
      const owner = ownerSeries(sub);
      if (!owner) continue;
      made.push({
        owner,
        line: owner.createPriceLine({
          price: h.price,
          color: h.color ?? "#787b86",
          lineWidth: 1,
          lineStyle: lineStyleOf(h.lineStyle ?? "dashed"),
          lineVisible: true,
          axisLabelVisible: true,
          title: h.title ?? "",
          axisLabelColor: "",
          axisLabelTextColor: "",
        }),
      });
    }
    state.hlines.set(item.key, { sig, items: made });
  }

  // 4) Markers (main pane, all indicators merged and time-sorted).
  const markers = buildMarkers(items).map((m) => ({
    time: m.time as UTCTimestamp,
    position: m.position,
    shape: m.shape,
    color: m.color,
    text: m.text,
  }));
  if (markers.length) {
    if (!state.markers) state.markers = createSeriesMarkers(candleSeries, markers);
    else state.markers.setMarkers(markers);
  } else if (state.markers) {
    state.markers.setMarkers([]);
  }

  // 5) Zones / bgColors / fills behind the candles.
  const layers: OverlayLayer[] = [];
  for (const item of items) {
    const layer = buildOverlayLayer(item.times, item.output);
    if (layer) layers.push(layer);
  }
  if (layers.length && !state.zones) state.zones = new CustomZonesPrimitive();
  if (state.zones) {
    if (!state.zonesAttached) {
      candleSeries.attachPrimitive(state.zones);
      state.zonesAttached = true;
    }
    state.zones.setLayers(layers);
  }

  // 6) Keep the main pane readable when custom sub-panes exist.
  const panes = chart.panes();
  if (subKeys.length > 0) {
    if (state.mainStretch == null) state.mainStretch = panes[0].getStretchFactor();
    panes[0].setStretchFactor(SUB_STRETCH);
  } else if (state.mainStretch != null) {
    panes[0].setStretchFactor(state.mainStretch);
    state.mainStretch = null;
  }
}
