"use client";

import { useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type Coordinate,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { DrawingPrimitive } from "@/components/drawings/primitive";
import { beginPlacement, finishPlacement } from "@/components/drawings/placement";
import { applyChartInteraction, chartPanLocked } from "@/components/drawings/interaction";
import type { DrawingTool } from "@/components/drawings/DrawingToolbar";
import { hitTestDrawings, magnetPrice } from "@/lib/drawings/geometry";
import type { Drawing, DrawingKind, DrawingPoint } from "@/lib/drawings/model";
import { bodyBarColor } from "@/lib/bodyHighlighter";
import { formatIst } from "@/lib/format";
import type { LinePoint } from "@/lib/indicators";
import { formatPrice, priceDigits, priceMinMove } from "@/lib/pairs";
import type { Alert, BodyHighlighterPrefs, Candle } from "@/lib/types";

type Props = {
  candles: Candle[];
  sma: LinePoint[];
  ema: LinePoint[];
  rsi: LinePoint[] | null;
  bodyHighlight: BodyHighlighterPrefs;
  alerts: Alert[];
  symbol: string;
  resetKey: string;
  placeArmed: boolean;
  drawings: Drawing[];
  tool: DrawingTool;
  magnet: boolean;
  selectedDrawingId: number | null;
  drawingStyle: { color: string; lineWidth: number; fillOpacity: number };
  drawingLabel: string;
  onCrosshair: (candle: Candle | null) => void;
  onNeedHistory: () => void;
  onAlertPrice: (id: number, price: number) => void;
  onPlacePrice: (price: number) => void;
  onSelectDrawing: (id: number | null) => void;
  onAddDrawing: (points: DrawingPoint[], kind: DrawingKind) => void;
  onMoveDrawing: (id: number, points: DrawingPoint[], before: DrawingPoint[]) => void;
};

type AlertMove = { id: number; start: number; price: number; x: number; y: number };

type ChartApi = {
  chart: IChartApi;
  candles: ISeriesApi<"Candlestick">;
  volume: ISeriesApi<"Histogram">;
  sma: ISeriesApi<"Line">;
  ema: ISeriesApi<"Line">;
  rsi: ISeriesApi<"Line"> | null;
  lines: Map<number, IPriceLine>;
  primitive: DrawingPrimitive;
};

export function PriceChart(props: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<ChartApi | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const prevRef = useRef<{ key: string; first: number; count: number } | null>(null);
  const alertDragRef = useRef<{ id: number; start: number; price: number } | null>(null);
  const pendingRef = useRef<AlertMove | null>(null);
  const [pending, setPending] = useState<AlertMove | null>(null);

  function dismissMove(save: boolean) {
    const move = pendingRef.current;
    if (!move) return;
    pendingRef.current = null;
    setPending(null);
    if (save) {
      propsRef.current.onAlertPrice(move.id, move.price);
      return;
    }
    const api = apiRef.current;
    if (api) placeLine(api, propsRef.current.alerts, propsRef.current.symbol, move.id, move.start);
  }

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const digits = priceDigits(props.symbol);
    const chart = createChart(host, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "#131722" },
        textColor: "#787b86",
        fontFamily: "IBM Plex Sans, sans-serif",
      },
      grid: {
        vertLines: { color: "#2a2e39" },
        horzLines: { color: "#2a2e39" },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: "#2a2e39" },
      timeScale: {
        borderColor: "#2a2e39",
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (time: Time) => (typeof time === "number" ? formatIst(time).replace(" IST", "") : ""),
      },
      localization: {
        timeFormatter: (time: Time) => (typeof time === "number" ? formatIst(time) : ""),
      },
    });
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: "#089981",
      downColor: "#f23645",
      borderVisible: false,
      wickUpColor: "#089981",
      wickDownColor: "#f23645",
      priceFormat: { type: "price", precision: digits, minMove: priceMinMove(props.symbol) },
    });
    const volume = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "volume",
    });
    chart.priceScale("volume").applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } });
    const sma = chart.addSeries(LineSeries, { color: "#e2b657", lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
    const ema = chart.addSeries(LineSeries, { color: "#7aa2ff", lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
    let rsi: ISeriesApi<"Line"> | null = null;
    if (props.rsi) {
      rsi = chart.addSeries(
        LineSeries,
        { color: "#c4b5fd", lineWidth: 2, priceLineVisible: false, lastValueVisible: true },
        1,
      );
      rsi.createPriceLine(guide(70));
      rsi.createPriceLine(guide(30));
    }
    const primitive = new DrawingPrimitive();
    candles.attachPrimitive(primitive);
    const api: ChartApi = { chart, candles, volume, sma, ema, rsi, lines: new Map(), primitive };
    apiRef.current = api;
    prevRef.current = null;

    const onRange = () => {
      const range = chart.timeScale().getVisibleLogicalRange();
      if (!range) return;
      const info = candles.barsInLogicalRange(range);
      if (info && info.barsBefore < 20) propsRef.current.onNeedHistory();
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(onRange);
    chart.subscribeCrosshairMove((param) => {
      const time = param.time;
      if (typeof time !== "number") {
        propsRef.current.onCrosshair(null);
        return;
      }
      const bar = param.seriesData.get(candles as unknown as ISeriesApi<SeriesType>);
      if (!bar || !("open" in bar)) {
        propsRef.current.onCrosshair(null);
        return;
      }
      propsRef.current.onCrosshair({
        time,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: null,
      });
    });

    let dragging: number | null = null;
    let drawDrag: { id: number; handle: number | "body"; before: DrawingPoint[]; startX: number; startY: number; moved: boolean } | null = null;
    let downX = 0;
    let downY = 0;
    const element = chart.chartElement();
    const root = rootRef.current ?? host;
    const local = (clientX: number, clientY: number) => {
      const rect = element.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const paneHeight = chart.panes()[0]?.getHeight() ?? element.clientHeight;
      if (y > paneHeight) return null;
      return { x, y };
    };
    const readPoint = (x: number, y: number): DrawingPoint | null => {
      const point = primitive.toPoint(x, y);
      if (!point) return null;
      const current = propsRef.current;
      if (!current.magnet) return point;
      return {
        ...point,
        price: magnetPrice(current.candles, point.time, point.price, y, (price) => primitive.priceY(price)),
      };
    };
    const lockPan = () => applyChartInteraction(chart, true);
    const onDown = (event: PointerEvent) => {
      const current = propsRef.current;
      const pos = local(event.clientX, event.clientY);
      const locked = chartPanLocked(current.tool, current.selectedDrawingId);
      if (locked) {
        event.preventDefault();
        event.stopPropagation();
        lockPan();
      }
      if (!pos) {
        if (locked && current.tool === "cursor") current.onSelectDrawing(null);
        return;
      }
      if (current.tool !== "cursor") {
        const point = readPoint(pos.x, pos.y);
        if (!point) return;
        primitive.placement = beginPlacement(current.tool, point, primitive.placement);
        downX = pos.x;
        downY = pos.y;
        root.setPointerCapture(event.pointerId);
        return;
      }
      const size = primitive.paneSize();
      const slop = event.pointerType === "touch" ? 16 : 8;
      const drawingHit = hitTestDrawings(primitive.visible(), (point) => primitive.project(point), pos.x, pos.y, size.width, size.height, slop);
      if (drawingHit) {
        if (!locked) {
          event.preventDefault();
          event.stopPropagation();
          lockPan();
        }
        current.onSelectDrawing(drawingHit.id);
        const drawing = primitive.drawings.find((item) => item.id === drawingHit.id);
        if (!drawing) return;
        drawDrag = {
          id: drawingHit.id,
          handle: drawingHit.handle,
          before: drawing.points.map((point) => ({ ...point })),
          startX: pos.x,
          startY: pos.y,
          moved: false,
        };
        root.setPointerCapture(event.pointerId);
        return;
      }
      if (current.selectedDrawingId != null) current.onSelectDrawing(null);
      const y = pos.y;
      const hit = hitLine(api, y);
      if (hit) {
        event.preventDefault();
        event.stopPropagation();
        dragging = hit;
        const waiting = pendingRef.current;
        const shown = api.lines.get(hit)?.options().price ?? 0;
        const start = waiting?.id === hit ? waiting.start : shown;
        if (waiting && waiting.id !== hit) placeLine(api, current.alerts, current.symbol, waiting.id, waiting.start);
        pendingRef.current = null;
        setPending(null);
        alertDragRef.current = { id: hit, start, price: shown };
        root.setPointerCapture(event.pointerId);
        return;
      }
      if (current.placeArmed) {
        const price = candles.coordinateToPrice(y as Coordinate);
        if (price != null) current.onPlacePrice(price);
      }
    };
    const onMove = (event: PointerEvent) => {
      const current = propsRef.current;
      if (drawDrag || (primitive.placement && current.tool !== "cursor") || chartPanLocked(current.tool, current.selectedDrawingId)) {
        event.preventDefault();
        event.stopPropagation();
      }
      const pos = local(event.clientX, event.clientY);
      if (!pos) return;
      if (drawDrag) {
        const drag = drawDrag;
        const cursor = readPoint(pos.x, pos.y);
        const origin = readPoint(drag.startX, drag.startY);
        if (!cursor || !origin) return;
        if (Math.hypot(pos.x - drag.startX, pos.y - drag.startY) > 4) drag.moved = true;
        const drawing = primitive.drawings.find((item) => item.id === drag.id);
        if (!drawing) return;
        const dt = cursor.time - origin.time;
        const dp = cursor.price - origin.price;
        const handle = drag.handle;
        const points = drag.before.map((point, index) => {
          if (handle === "body") {
            if (drawing.kind === "hline") return { ...point, price: point.price + dp };
            return { time: point.time + dt, price: point.price + dp };
          }
          return index === handle ? cursor : point;
        });
        primitive.live = { id: drag.id, points };
        primitive.redraw();
        return;
      }
      const placing = primitive.placement;
      if (placing && current.tool !== "cursor") {
        root.style.cursor = "crosshair";
        const cursor = readPoint(pos.x, pos.y);
        if (!cursor) return;
        if (Math.hypot(pos.x - downX, pos.y - downY) > 6 && placing.anchors.length === 1 && placing.kind !== "hline" && placing.kind !== "text") {
          primitive.preview = previewOf(current, [placing.anchors[0], cursor]);
          primitive.redraw();
        }
        return;
      }
      const y = pos.y;
      if (dragging == null) {
        const size = primitive.paneSize();
        const hover = hitTestDrawings(primitive.visible(), (point) => primitive.project(point), pos.x, pos.y, size.width, size.height);
        const cursor = current.tool !== "cursor" ? "crosshair" : hover || hitLine(api, y) ? "ns-resize" : "";
        root.style.cursor = cursor;
        element.style.cursor = cursor;
        return;
      }
      const price = candles.coordinateToPrice(y as Coordinate);
      const line = api.lines.get(dragging);
      if (price == null || !line || !(price > 0)) return;
      const drag = alertDragRef.current;
      if (drag && drag.id === dragging) drag.price = price;
      const alert = propsRef.current.alerts.find((item) => item.id === dragging);
      line.applyOptions(alert ? { ...lineOptions(alert, alert.symbol), price } : { price });
    };
    const endAlertDrag = (event?: PointerEvent) => {
      const drag = alertDragRef.current;
      if (!drag) return;
      alertDragRef.current = null;
      dragging = null;
      if (!(drag.price > 0) || drag.price === drag.start) {
        placeLine(api, propsRef.current.alerts, propsRef.current.symbol, drag.id, drag.start);
        return;
      }
      const rect = host.getBoundingClientRect();
      const rawX = event ? event.clientX - rect.left : rect.width / 2;
      const rawY = event ? event.clientY - rect.top + 14 : rect.height / 2;
      const move: AlertMove = {
        id: drag.id,
        start: drag.start,
        price: drag.price,
        x: Math.min(Math.max(8, rawX), Math.max(8, rect.width - 228)),
        y: Math.min(Math.max(8, rawY), Math.max(8, rect.height - 44)),
      };
      pendingRef.current = move;
      setPending(move);
    };
    const onUp = (event: PointerEvent) => {
      endAlertDrag(event);
      const pos = local(event.clientX, event.clientY);
      if (drawDrag) {
        const live = primitive.live;
        const drag = drawDrag;
        drawDrag = null;
        primitive.live = null;
        if (drag.moved && live) propsRef.current.onMoveDrawing(drag.id, live.points, drag.before);
        primitive.redraw();
        return;
      }
      const placing = primitive.placement;
      const current = propsRef.current;
      if (current.tool === "cursor") {
        if (primitive.placement || primitive.preview) {
          primitive.placement = null;
          primitive.preview = null;
          primitive.redraw();
        }
        return;
      }
      if (placing && pos) {
        const point = readPoint(pos.x, pos.y);
        if (!point) return;
        const moved = Math.hypot(pos.x - downX, pos.y - downY) > 6;
        const finished = finishPlacement(placing, point, moved);
        if (!finished) {
          primitive.preview = previewOf(current, placing.anchors);
          primitive.redraw();
          return;
        }
        primitive.placement = null;
        primitive.preview = null;
        primitive.redraw();
        if (placing.kind) current.onAddDrawing(finished, placing.kind);
        return;
      }
    };
    const onCancel = (event: PointerEvent) => {
      endAlertDrag(event);
      if (drawDrag) {
        drawDrag = null;
        primitive.live = null;
        primitive.redraw();
      }
    };
    const swallowTouch = (event: TouchEvent) => {
      const touch = event.touches[0] || event.changedTouches[0];
      if (!touch) return;
      const current = propsRef.current;
      let block = chartPanLocked(current.tool, current.selectedDrawingId) || drawDrag != null || primitive.placement != null;
      if (!block) {
        const pos = local(touch.clientX, touch.clientY);
        if (pos) {
          const size = primitive.paneSize();
          block = hitTestDrawings(primitive.visible(), (point) => primitive.project(point), pos.x, pos.y, size.width, size.height, 16) != null;
        }
      }
      if (!block) return;
      // Stop the chart's own touch handler. preventDefault belongs on touchmove:
      // calling it on touchstart can suppress the pointer events that place the drawing.
      event.stopPropagation();
      if (event.type === "touchmove" && event.cancelable) event.preventDefault();
    };
    const touchOpts = { capture: true, passive: false } as const;
    root.addEventListener("pointerdown", onDown, true);
    root.addEventListener("pointermove", onMove, true);
    root.addEventListener("pointerup", onUp, true);
    root.addEventListener("pointercancel", onCancel, true);
    root.addEventListener("touchstart", swallowTouch, touchOpts);
    root.addEventListener("touchmove", swallowTouch, touchOpts);

    return () => {
      root.removeEventListener("pointerdown", onDown, true);
      root.removeEventListener("pointermove", onMove, true);
      root.removeEventListener("pointerup", onUp, true);
      root.removeEventListener("pointercancel", onCancel, true);
      root.removeEventListener("touchstart", swallowTouch, touchOpts);
      root.removeEventListener("touchmove", swallowTouch, touchOpts);
      chart.remove();
      apiRef.current = null;
    };
    // Recreate when the symbol precision or the RSI pane changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.symbol, props.rsi != null]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    const { candles, sma, ema, rsi, alerts, resetKey, symbol, bodyHighlight } = props;
    const logical = api.chart.timeScale().getVisibleLogicalRange();
    const prev = prevRef.current;
    api.candles.applyOptions({
      borderVisible: bodyHighlight.enabled,
      borderUpColor: "#089981",
      borderDownColor: "#f23645",
    });
    api.candles.setData(candles.map((candle) => {
      const bar = {
        time: candle.time as UTCTimestamp,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
      };
      if (!bodyHighlight.enabled) return bar;
      const color = bodyBarColor(candle, bodyHighlight.ranges);
      if (!color) return bar;
      return { ...bar, color, wickColor: color, borderColor: color };
    }));
    const hasVolume = candles.some((candle) => candle.volume != null && candle.volume > 0);
    api.volume.applyOptions({ visible: hasVolume });
    api.volume.setData(
      hasVolume
        ? candles.map((candle) => ({
            time: candle.time as UTCTimestamp,
            value: candle.volume ?? 0,
            color: candle.close >= candle.open ? "rgba(8,153,129,0.45)" : "rgba(242,54,69,0.45)",
          }))
        : [],
    );
    api.sma.setData(sma.map((point) => ({ time: point.time as UTCTimestamp, value: point.value })));
    api.ema.setData(ema.map((point) => ({ time: point.time as UTCTimestamp, value: point.value })));
    api.rsi?.setData((rsi ?? []).map((point) => ({ time: point.time as UTCTimestamp, value: point.value })));
    syncLines(api, alerts, symbol);
    const held = alertDragRef.current ?? pendingRef.current;
    if (held) placeLine(api, alerts, symbol, held.id, held.price);

    if (!prev || prev.key !== resetKey || prev.count === 0) {
      const width = Math.min(140, Math.max(candles.length, 1));
      api.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, candles.length - width), to: candles.length + 3 });
    } else if (logical) {
      const prepended = candles.findIndex((candle) => candle.time === prev.first);
      if (prepended > 0) {
        const appended = candles.length - prev.count - prepended;
        const atTip = logical.to > prev.count - 2;
        const extra = atTip && appended > 0 ? appended : 0;
        api.chart.timeScale().setVisibleLogicalRange({
          from: logical.from + prepended + extra,
          to: logical.to + prepended + extra,
        });
      }
    }
    if (candles.length) prevRef.current = { key: resetKey, first: candles[0].time, count: candles.length };
    api.primitive.redraw();
  }, [props.candles, props.sma, props.ema, props.rsi, props.alerts, props.resetKey, props.symbol, props.bodyHighlight]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    api.primitive.drawings = props.drawings;
    api.primitive.selectedId = props.selectedDrawingId;
    if (props.tool === "cursor") {
      api.primitive.placement = null;
      api.primitive.preview = null;
    }
    applyChartInteraction(api.chart, chartPanLocked(props.tool, props.selectedDrawingId));
    api.primitive.redraw();
  }, [props.drawings, props.selectedDrawingId, props.tool, props.symbol, props.rsi != null]);

  useEffect(() => {
    if (!pending) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      dismissMove(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending]);

  const moved = pending ? props.alerts.find((alert) => alert.id === pending.id) : null;
  const panLocked = chartPanLocked(props.tool, props.selectedDrawingId);
  return (
    <div ref={rootRef} className={panLocked ? "chart chart-locked" : "chart"}>
      <div ref={hostRef} className="chart-canvas" />
      <div className="draw-overlay" data-active={panLocked ? "true" : "false"} aria-hidden="true" />
      {pending && moved ? (
        <div className="alert-move" style={{ left: pending.x, top: pending.y }} role="dialog" aria-label="Move alert">
          <span>
            Move to <b>{formatPrice(moved.symbol, pending.price)}</b>?
          </span>
          <button type="button" className="solid" onClick={() => dismissMove(true)}>
            Move
          </button>
          <button type="button" className="ghost" onClick={() => dismissMove(false)}>
            Cancel
          </button>
        </div>
      ) : null}
    </div>
  );
}

function placeLine(api: ChartApi, alerts: Alert[], symbol: string, id: number, price: number) {
  const line = api.lines.get(id);
  if (!line) return;
  const alert = alerts.find((item) => item.id === id);
  line.applyOptions(alert ? { ...lineOptions(alert, symbol), price } : { price });
}

function syncLines(api: ChartApi, alerts: Alert[], symbol: string) {
  const ids = new Set(alerts.map((alert) => alert.id));
  for (const [id, line] of api.lines) {
    if (!ids.has(id)) {
      api.candles.removePriceLine(line);
      api.lines.delete(id);
    }
  }
  for (const alert of alerts) {
    const options = lineOptions(alert, symbol);
    const existing = api.lines.get(alert.id);
    if (existing) existing.applyOptions(options);
    else api.lines.set(alert.id, api.candles.createPriceLine(options));
  }
}

function lineOptions(alert: Alert, symbol: string) {
  const color = !alert.enabled ? "#787b86" : alert.direction === "up" ? "#089981" : alert.direction === "down" ? "#f23645" : "#e2b657";
  const arrow = alert.direction === "up" ? "↑" : alert.direction === "down" ? "↓" : "↕";
  return {
    price: alert.price,
    color,
    lineWidth: 1 as const,
    lineStyle: alert.enabled ? LineStyle.Solid : LineStyle.Dashed,
    lineVisible: true,
    axisLabelVisible: true,
    title: alert.enabled ? `${arrow} ${formatPrice(symbol, alert.price)}` : "fired",
    axisLabelColor: "",
    axisLabelTextColor: "",
    hitTestTolerance: 6,
  };
}

function guide(price: number) {
  return {
    price,
    color: "#3c4d63",
    lineWidth: 1 as const,
    lineStyle: LineStyle.Dashed,
    lineVisible: true,
    axisLabelVisible: true,
    title: "",
    axisLabelColor: "",
    axisLabelTextColor: "",
    hitTestTolerance: 0,
  };
}

function previewOf(current: Props, points: DrawingPoint[]): Drawing {
  return {
    id: 0,
    symbol: current.symbol,
    kind: current.tool === "cursor" ? "hline" : current.tool,
    points,
    color: current.drawingStyle.color,
    lineWidth: current.drawingStyle.lineWidth,
    fillOpacity: current.drawingStyle.fillOpacity,
    text: current.drawingLabel,
  };
}

function hitLine(api: ChartApi, y: number): number | null {
  let best: number | null = null;
  let distance = 8;
  for (const [id, line] of api.lines) {
    const coord = api.candles.priceToCoordinate(line.options().price);
    if (coord == null) continue;
    const delta = Math.abs(coord - y);
    if (delta <= distance) {
      best = id;
      distance = delta;
    }
  }
  return best;
}
