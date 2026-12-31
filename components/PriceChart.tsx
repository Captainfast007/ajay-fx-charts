"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
import {
  applyChartInteraction,
  blockChartEvent,
  chartPanLocked,
  holdChartView,
  pickChartTarget,
  pointerSlop,
  priceFlagSlop,
  shouldLockChart,
  type ChartHold,
  type ChartTarget,
} from "@/components/drawings/interaction";
import type { DrawingTool } from "@/components/drawings/DrawingToolbar";
import { hitTestDrawings, magnetPrice, nearestAlertLine } from "@/lib/drawings/geometry";
import type { Drawing, DrawingKind, DrawingPoint } from "@/lib/drawings/model";
import { bodyBarColor } from "@/lib/bodyHighlighter";
import { detectJeremyZones, jeremyBarColorMap } from "@/lib/indicators/jeremyZones";
import { hurstRegime, hurstSeries, latestHurstVerdict } from "@/lib/indicators/hurst";
import { CustomZonesPrimitive } from "@/lib/indicators/customZonesPrimitive";
import { formatIst, formatIstTick } from "@/lib/format";
import type { LinePoint } from "@/lib/indicators";
import { activeIndicators, mergeBarColors, type RenderItem } from "@/lib/indicators/customMapping";
import { createCustomState, syncCustom, type CustomState } from "@/lib/indicators/customRender";
import type { CustomIndicator } from "@/lib/indicators/types";
import { useCustomIndicators } from "@/lib/indicators/useCustomIndicators";
import { formatPrice, priceDigits, priceMinMove } from "@/lib/pairs";
import type { Alert, BodyHighlighterPrefs, Candle, HurstPrefs, JeremyZonePrefs } from "@/lib/types";
import { applyTickToCandle, type LiveTick } from "@/lib/live/twelveDataWs";

type Props = {
  candles: Candle[];
  sma: LinePoint[];
  ema: LinePoint[];
  rsi: LinePoint[] | null;
  bodyHighlight: BodyHighlighterPrefs;
  jeremyZones: JeremyZonePrefs;
  hurst: HurstPrefs;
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
  /** Saved custom indicators; only those with enabled === true are executed and rendered. */
  customIndicators?: CustomIndicator[];
  /** Live "Test on Chart" preview; rendered even when enabled === false. Replaces a saved indicator with the same id. */
  previewIndicator?: CustomIndicator | null;
  /** Latest run errors, key = String(id) ("preview" for the preview). Called only when the map changes. */
  onCustomIndicatorErrors?: (errors: Record<string, string>) => void;
  /** Latest live WebSocket tick for this chart's symbol. Applied with series.update (no full redraw). */
  liveTick?: LiveTick | null;
  /** Desktop grid lines (off by default). */
  gridVisible?: boolean;
  /** Chart timeframe ("15m", "1D") used to place the tick in the right bar. */
  interval?: string;
  /** Reports the live-updated latest bar so the OHLC readout can follow ticks. */
  onLiveCandle?: (candle: Candle) => void;
  /** Reports whether the user has scrolled back in history (shows TradingView-style >> button). */
  onScrolledBack?: (scrolled: boolean) => void;
  /** Fires when the user double-taps the price scale to reset auto-scale. */
  onAutoScaleReset?: () => void;
};

type AlertMove = { id: number; start: number; price: number; x: number; y: number };

type ChartApi = {
  chart: IChartApi;
  candles: ISeriesApi<"Candlestick">;
  volume: ISeriesApi<"Histogram">;
  sma: ISeriesApi<"Line">;
  ema: ISeriesApi<"Line">;
  rsi: ISeriesApi<"Line"> | null;
  hurstUp: ISeriesApi<"Line"> | null;
  hurstDown: ISeriesApi<"Line"> | null;
  hurstFlat: ISeriesApi<"Line"> | null;
  hurstGuide: ISeriesApi<"Line"> | null;
  lines: Map<number, IPriceLine>;
  primitive: DrawingPrimitive;
  custom: CustomState;
  zones: CustomZonesPrimitive;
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
  const gestureRef = useRef(false);
  const pinnedIdRef = useRef<number | null>(null);
  const [pending, setPending] = useState<AlertMove | null>(null);
  const [gestureLock, setGestureLock] = useState(false);
  const liveBarRef = useRef<{ key: string; candle: Candle } | null>(null);
  const customRuns = useCustomIndicators(props.candles, props.customIndicators, props.previewIndicator, props.resetKey);
  const customItems = useMemo<RenderItem[]>(() => {
    const byKey = new Map(activeIndicators(props.customIndicators, props.previewIndicator).map((item) => [item.key, item.indicator]));
    const out: RenderItem[] = [];
    for (const result of customRuns.results) {
      const indicator = byKey.get(result.key);
      if (indicator) out.push({ ...result, indicator });
    }
    return out;
  }, [customRuns.results, props.customIndicators, props.previewIndicator]);
  const customBarColors = useMemo(() => mergeBarColors(customItems), [customItems]);
  const jeremy = useMemo(
    () => (props.jeremyZones.enabled ? detectJeremyZones(props.candles, props.jeremyZones) : null),
    [props.candles, props.jeremyZones],
  );
  const jeremyBarColors = useMemo(
    () => (jeremy && props.jeremyZones.highlightExplosive ? jeremyBarColorMap(props.candles, jeremy.barColors) : null),
    [jeremy, props.candles, props.jeremyZones.highlightExplosive],
  );
  const errorSigRef = useRef("{}");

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
    // Full-bleed black chart on phone and desktop.
    const chart = createChart(host, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "#000000" },
        textColor: "#8c8c8c",
        fontFamily: '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: typeof window !== "undefined" && window.innerWidth < 768 ? "rgba(255, 255, 255, 0.045)" : "rgba(42, 46, 57, 0)", style: LineStyle.Dotted },
        horzLines: { color: typeof window !== "undefined" && window.innerWidth < 768 ? "rgba(255, 255, 255, 0.045)" : "rgba(42, 46, 57, 0)", style: LineStyle.Dotted },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "#4a4a4a", labelBackgroundColor: "#262626" },
        horzLine: { color: "#4a4a4a", labelBackgroundColor: "#262626" },
      },
      rightPriceScale: { borderColor: "#1f1f1f" },
      timeScale: {
        borderColor: "#1f1f1f",
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 6,
        tickMarkFormatter: (time: Time, tickMarkType: number) => (typeof time === "number" ? formatIstTick(time, tickMarkType) : ""),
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
    const zones = new CustomZonesPrimitive();
    candles.attachPrimitive(zones);
    let hurstUp: ISeriesApi<"Line"> | null = null;
    let hurstDown: ISeriesApi<"Line"> | null = null;
    let hurstFlat: ISeriesApi<"Line"> | null = null;
    let hurstGuide: ISeriesApi<"Line"> | null = null;
    if (props.hurst.enabled) {
      const pane = props.rsi ? 2 : 1;
      const hurstOpts = {
        lineWidth: 2 as const,
        priceLineVisible: false,
        lastValueVisible: true,
        priceFormat: { type: "price" as const, precision: 2, minMove: 0.01 },
        autoscaleInfoProvider: (original: () => { priceRange: { minValue: number; maxValue: number } } | null) => {
          const base = original();
          const minValue = Math.min(base?.priceRange.minValue ?? props.hurst.lower, props.hurst.lower, 0.5);
          const maxValue = Math.max(base?.priceRange.maxValue ?? props.hurst.upper, props.hurst.upper, 0.5);
          return { priceRange: { minValue, maxValue } };
        },
      };
      hurstGuide = chart.addSeries(LineSeries, { ...hurstOpts, color: "rgba(0,0,0,0)", lastValueVisible: false, crosshairMarkerVisible: false }, pane);
      hurstUp = chart.addSeries(LineSeries, { ...hurstOpts, color: "#26a69a" }, pane);
      hurstDown = chart.addSeries(LineSeries, { ...hurstOpts, color: "#ef5350" }, pane);
      hurstFlat = chart.addSeries(LineSeries, { ...hurstOpts, color: "#9aa0a6" }, pane);
      const levels = [
        { price: props.hurst.lower, title: props.hurst.lower.toFixed(2) },
        { price: 0.5, title: "0.50" },
        { price: props.hurst.upper, title: props.hurst.upper.toFixed(2) },
      ];
      for (const level of levels) {
        hurstGuide.createPriceLine({
          price: level.price,
          color: "#787b86",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: level.title,
        });
      }
    }
    const api: ChartApi = { chart, candles, volume, sma, ema, rsi, hurstUp, hurstDown, hurstFlat, hurstGuide, lines: new Map(), primitive, custom: createCustomState(), zones };
    apiRef.current = api;
    prevRef.current = null;

    let wasScrolledBack = false;
    const onRange = () => {
      const range = chart.timeScale().getVisibleLogicalRange();
      if (!range) return;
      const info = candles.barsInLogicalRange(range);
      if (info && info.barsBefore < 20) propsRef.current.onNeedHistory();
      if (info) {
        const scrolled = info.barsAfter > 3;
        if (scrolled !== wasScrolledBack) {
          wasScrolledBack = scrolled;
          propsRef.current.onScrolledBack?.(scrolled);
        }
      }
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

    let drawDrag: { id: number; handle: number | "body"; before: DrawingPoint[]; startX: number; startY: number; moved: boolean } | null = null;
    let downX = 0;
    let downY = 0;
    let began = false;
    let activeTouch: number | null = null;
    let hold: ChartHold | null = null;
    let lastScaleTap = 0;
    const element = chart.chartElement();
    const root = rootRef.current ?? host;
    root.style.touchAction = "none";
    host.style.touchAction = "none";
    element.style.touchAction = "none";
    pinnedIdRef.current = propsRef.current.selectedDrawingId;

    const metrics = () => {
      const pane = chart.panes()[0];
      const row = pane?.getHTMLElement() ?? null;
      const left = chart.priceScale("left").width();
      const axisWidth = chart.priceScale("right").width();
      return {
        row,
        left,
        axisWidth,
        paneWidth: Math.max(0, (row?.clientWidth ?? 0) - left - axisWidth),
        paneHeight: pane?.getHeight() ?? 0,
      };
    };
    const locate = (clientX: number, clientY: number) => {
      const { row, left } = metrics();
      if (!row) return null;
      const rect = row.getBoundingClientRect();
      return { x: clientX - rect.left - left, y: clientY - rect.top };
    };
    const inPane = (pos: { x: number; y: number } | null): pos is { x: number; y: number } => {
      if (!pos) return false;
      const { paneHeight } = metrics();
      return pos.y >= 0 && pos.y <= paneHeight;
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
    const targetAt = (pos: { x: number; y: number }, pointerType: string): ChartTarget | null => {
      const { paneWidth, paneHeight, axisWidth } = metrics();
      if (pos.y < 0 || pos.y > paneHeight) return null;
      const slop = pointerSlop(pointerType);
      const drawing = hitTestDrawings(
        primitive.visible(),
        (point) => primitive.project(point),
        pos.x,
        pos.y,
        paneWidth,
        paneHeight,
        slop,
      );
      const lines: { id: number; y: number }[] = [];
      for (const [id, line] of api.lines) {
        const y = candles.priceToCoordinate(line.options().price);
        if (y != null) lines.push({ id, y });
      }
      const flagId = nearestAlertLine(lines, pos.x, pos.y, paneWidth, axisWidth, slop, priceFlagSlop(pointerType));
      const onPriceScale = axisWidth > 0 && pos.x >= paneWidth - 4;
      return pickChartTarget({ drawing, flagId, onPriceScale });
    };
    const fromChart = (event: Event) => event.target instanceof Node && root.contains(event.target);
    const isControl = (event: Event) =>
      event.target instanceof Element && Boolean(event.target.closest("button, a, input, select, textarea, [role='dialog']"));
    const selectDrawing = (id: number | null) => {
      pinnedIdRef.current = id;
      propsRef.current.onSelectDrawing(id);
    };
    const selectedNow = () => pinnedIdRef.current ?? propsRef.current.selectedDrawingId;
    const armHold = () => {
      if (!hold) hold = holdChartView(chart, candles.priceScale());
    };
    const disarmHold = () => {
      hold?.release();
      hold = null;
    };
    const syncLock = () => {
      applyChartInteraction(chart, chartPanLocked(propsRef.current.tool, selectedNow()) || gestureRef.current);
    };
    const placeArmedPrice = (y: number) => {
      const current = propsRef.current;
      if (!current.placeArmed || current.tool !== "cursor") return;
      const price = candles.coordinateToPrice(y as Coordinate);
      if (price != null) current.onPlacePrice(price);
    };
    const startGesture = (clientX: number, clientY: number, pointerType: string, event: Event): boolean => {
      const current = propsRef.current;
      const raw = locate(clientX, clientY);
      const pos = inPane(raw) ? raw : null;
      const target = pos ? targetAt(pos, pointerType) : null;
      const selected = selectedNow();
      const lock = shouldLockChart({ tool: current.tool, selectedId: selected, hit: target != null, gesture: false });
      if (!lock) {
        if (pos) placeArmedPrice(pos.y);
        return false;
      }
      // Synchronous: lightweight-charts pans on the same mousedown/touchstart that
      // hits a flag or drawing, before React can commit selectedId.
      blockChartEvent(event);
      began = true;
      gestureRef.current = true;
      setGestureLock(true);
      armHold();
      applyChartInteraction(chart, true);
      if (!pos) {
        if (current.tool === "cursor" && selected != null) selectDrawing(null);
        return true;
      }
      if (current.tool !== "cursor") {
        const point = readPoint(pos.x, pos.y);
        if (!point) return true;
        primitive.placement = beginPlacement(current.tool, point, primitive.placement);
        downX = pos.x;
        downY = pos.y;
        return true;
      }
      if (target?.kind === "drawing") {
        selectDrawing(target.id);
        const drawing = primitive.drawings.find((item) => item.id === target.id);
        if (!drawing) return true;
        drawDrag = {
          id: target.id,
          handle: target.handle,
          before: drawing.points.map((point) => ({ ...point })),
          startX: pos.x,
          startY: pos.y,
          moved: false,
        };
        return true;
      }
      if (target?.kind === "flag") {
        if (selected != null) selectDrawing(null);
        const waiting = pendingRef.current;
        const shown = api.lines.get(target.id)?.options().price ?? 0;
        const start = waiting?.id === target.id ? waiting.start : shown;
        if (waiting && waiting.id !== target.id) placeLine(api, current.alerts, current.symbol, waiting.id, waiting.start);
        pendingRef.current = null;
        setPending(null);
        alertDragRef.current = { id: target.id, start, price: shown };
        return true;
      }
      if (selected != null) selectDrawing(null);
      placeArmedPrice(pos.y);
      return true;
    };
    const dragTo = (clientX: number, clientY: number) => {
      hold?.restore();
      const pos = locate(clientX, clientY);
      if (!pos) return;
      const current = propsRef.current;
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
      const drag = alertDragRef.current;
      if (!drag) return;
      const price = candles.coordinateToPrice(pos.y as Coordinate);
      const line = api.lines.get(drag.id);
      if (price == null || !line || !(price > 0)) return;
      drag.price = price;
      const alert = current.alerts.find((item) => item.id === drag.id);
      line.applyOptions(alert ? { ...lineOptions(alert, alert.symbol), price } : { price });
    };
    const updateCursor = (clientX: number, clientY: number, pointerType: string) => {
      const current = propsRef.current;
      const raw = locate(clientX, clientY);
      const pos = inPane(raw) ? raw : null;
      if (!pos) {
        root.style.cursor = "";
        element.style.cursor = "";
        return;
      }
      if (current.tool !== "cursor") {
        root.style.cursor = "crosshair";
        element.style.cursor = "crosshair";
        return;
      }
      const cursor = targetAt(pos, pointerType) ? "ns-resize" : "";
      root.style.cursor = cursor;
      element.style.cursor = cursor;
    };
    const endAlertDrag = (point?: { clientX: number; clientY: number }) => {
      const drag = alertDragRef.current;
      if (!drag) return;
      alertDragRef.current = null;
      if (!(drag.price > 0) || drag.price === drag.start) {
        placeLine(api, propsRef.current.alerts, propsRef.current.symbol, drag.id, drag.start);
        return;
      }
      const rect = host.getBoundingClientRect();
      const rawX = point ? point.clientX - rect.left : rect.width / 2;
      const rawY = point ? point.clientY - rect.top + 14 : rect.height / 2;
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
    const finish = (clientX: number | null, clientY: number | null, cancel: boolean, point?: { clientX: number; clientY: number }) => {
      if (!began) return;
      began = false;
      gestureRef.current = false;
      activeTouch = null;
      setGestureLock(false);
      const pos = clientX != null && clientY != null ? locate(clientX, clientY) : null;
      if (alertDragRef.current) endAlertDrag(point);
      if (drawDrag) {
        const live = primitive.live;
        const drag = drawDrag;
        drawDrag = null;
        primitive.live = null;
        if (!cancel && drag.moved && live) propsRef.current.onMoveDrawing(drag.id, live.points, drag.before);
        primitive.redraw();
      } else {
        const placing = primitive.placement;
        const current = propsRef.current;
        if (current.tool === "cursor") {
          if (primitive.placement || primitive.preview) {
            primitive.placement = null;
            primitive.preview = null;
            primitive.redraw();
          }
        } else if (!cancel && placing && pos && inPane(pos)) {
          const pointAt = readPoint(pos.x, pos.y);
          if (pointAt) {
            const moved = Math.hypot(pos.x - downX, pos.y - downY) > 6;
            const finished = finishPlacement(placing, pointAt, moved);
            if (!finished) {
              primitive.preview = previewOf(current, placing.anchors);
              primitive.redraw();
            } else {
              primitive.placement = null;
              primitive.preview = null;
              primitive.redraw();
              if (placing.kind) current.onAddDrawing(finished, placing.kind);
            }
          }
        }
      }
      disarmHold();
      syncLock();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!fromChart(event) || isControl(event) || event.button !== 0) return;
      if (began) {
        blockChartEvent(event);
        try {
          root.setPointerCapture(event.pointerId);
        } catch {
          // The pointer can already be gone on a cancelled touch.
        }
        return;
      }
      if (!startGesture(event.clientX, event.clientY, event.pointerType || "mouse", event)) return;
      try {
        root.setPointerCapture(event.pointerId);
      } catch {
        // Capture is optional; touchend still ends the gesture.
      }
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!began) {
        if (fromChart(event)) updateCursor(event.clientX, event.clientY, event.pointerType || "mouse");
        return;
      }
      blockChartEvent(event);
      dragTo(event.clientX, event.clientY);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (!began) return;
      finish(event.clientX, event.clientY, false, event);
    };
    const onPointerCancel = (event: PointerEvent) => {
      finish(event.clientX, event.clientY, true, event);
    };
    const onMouseDown = (event: MouseEvent) => {
      if (!fromChart(event) || isControl(event) || event.button !== 0) return;
      if (began) {
        blockChartEvent(event);
        return;
      }
      startGesture(event.clientX, event.clientY, "mouse", event);
    };
    const onMouseMove = (event: MouseEvent) => {
      if (!began) return;
      blockChartEvent(event);
      dragTo(event.clientX, event.clientY);
    };
    const touchOf = (event: TouchEvent) => {
      const list = event.type === "touchend" || event.type === "touchcancel" ? event.changedTouches : event.touches;
      return Array.from(list).find((item) => item.identifier === activeTouch) ?? list[0] ?? null;
    };
    const onTouchStart = (event: TouchEvent) => {
      if (!fromChart(event) || isControl(event)) return;
      if (event.touches.length > 1 && !began) return;
      const touch = event.changedTouches[0];
      if (!touch) return;
      if (began) {
        blockChartEvent(event);
        return;
      }
      if (!startGesture(touch.clientX, touch.clientY, "touch", event)) return;
      activeTouch = touch.identifier;
    };
    const onTouchMove = (event: TouchEvent) => {
      if (!began) return;
      const touch = touchOf(event);
      if (!touch) return;
      blockChartEvent(event);
      dragTo(touch.clientX, touch.clientY);
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (!began) return;
      const touch = touchOf(event);
      if (touch && activeTouch != null && touch.identifier !== activeTouch) return;
      finish(touch?.clientX ?? null, touch?.clientY ?? null, false, touch ?? undefined);
    };
    const onTouchCancel = (event: TouchEvent) => {
      if (!began) return;
      const touch = touchOf(event);
      finish(touch?.clientX ?? null, touch?.clientY ?? null, true, touch ?? undefined);
    };
    const capture = true;
    const touchOpts = { capture: true, passive: false } as const;
    root.addEventListener("pointerdown", onPointerDown, capture);
    root.addEventListener("pointermove", onPointerMove, capture);
    root.addEventListener("pointerup", onPointerUp, capture);
    root.addEventListener("pointercancel", onPointerCancel, capture);
    root.addEventListener("mousedown", onMouseDown, capture);
    root.addEventListener("mousemove", onMouseMove, capture);
    root.addEventListener("touchstart", onTouchStart, touchOpts);
    root.addEventListener("touchmove", onTouchMove, touchOpts);
    root.addEventListener("touchend", onTouchEnd, touchOpts);
    root.addEventListener("touchcancel", onTouchCancel, touchOpts);

    return () => {
      root.removeEventListener("pointerdown", onPointerDown, capture);
      root.removeEventListener("pointermove", onPointerMove, capture);
      root.removeEventListener("pointerup", onPointerUp, capture);
      root.removeEventListener("pointercancel", onPointerCancel, capture);
      root.removeEventListener("mousedown", onMouseDown, capture);
      root.removeEventListener("mousemove", onMouseMove, capture);
      root.removeEventListener("touchstart", onTouchStart, touchOpts);
      root.removeEventListener("touchmove", onTouchMove, touchOpts);
      root.removeEventListener("touchend", onTouchEnd, touchOpts);
      root.removeEventListener("touchcancel", onTouchCancel, touchOpts);
      disarmHold();
      gestureRef.current = false;
      began = false;
      chart.remove();
      apiRef.current = null;
    };
    // Recreate when the symbol precision or the RSI pane changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.symbol, props.rsi != null, props.hurst.enabled, props.hurst.lower, props.hurst.upper]);

  // Desktop grid toggle (the chart is created with hidden grid lines).
  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    const mobile = typeof window !== "undefined" && window.innerWidth < 768;
    const color = props.gridVisible ? "#2a2e39" : mobile ? "rgba(255, 255, 255, 0.045)" : "rgba(42, 46, 57, 0)";
    const style = props.gridVisible ? LineStyle.Solid : LineStyle.Dotted;
    api.chart.applyOptions({ grid: { vertLines: { color, style }, horzLines: { color, style } } });
  }, [props.gridVisible, props.symbol, props.rsi != null]);


  // Live ticks: update only the latest bar through series.update so panning/zoom and drawings are untouched.
  useEffect(() => {
    const api = apiRef.current;
    const tick = props.liveTick;
    if (!api || !tick || !props.interval || tick.symbol !== props.symbol) return;
    const base = props.candles[props.candles.length - 1];
    if (!base) return;
    const key = `${props.symbol}:${props.interval}`;
    const prevLive = liveBarRef.current && liveBarRef.current.key === key ? liveBarRef.current.candle : null;
    const last = prevLive && prevLive.time >= base.time ? mergeLive(base, prevLive) : base;
    const result = applyTickToCandle(last, tick.price, tick.time, props.interval);
    if (!result) return;
    liveBarRef.current = { key, candle: result.candle };
    paintLive(api, result.candle, props);
    propsRef.current.onLiveCandle?.(result.candle);
    if (props.jeremyZones.enabled) {
      const liveCandles = props.candles.map((item, index, all) =>
        index === all.length - 1 && item.time === result.candle.time ? result.candle : item,
      );
      const next = detectJeremyZones(liveCandles, props.jeremyZones);
      api.zones.setLayers(next.overlay ? [next.overlay] : []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.liveTick]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    const { candles, sma, ema, rsi, alerts, resetKey, symbol, bodyHighlight } = props;
    const logical = api.chart.timeScale().getVisibleLogicalRange();
    const prev = prevRef.current;
    api.candles.applyOptions({
      borderVisible: bodyHighlight.enabled || customBarColors != null || jeremyBarColors != null,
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
      const custom = customBarColors?.get(candle.time);
      if (custom) return { ...bar, color: custom, wickColor: custom, borderColor: custom };
      const explosive = jeremyBarColors?.get(candle.time);
      if (explosive) return { ...bar, color: explosive, wickColor: explosive, borderColor: explosive };
      if (!bodyHighlight.enabled) return bar;
      const color = bodyBarColor(candle, bodyHighlight.ranges);
      if (!color) return bar;
      return { ...bar, color, wickColor: color, borderColor: color };
    }));
    api.zones.setLayers(jeremy?.overlay ? [jeremy.overlay] : []);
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
    if (api.hurstUp && api.hurstDown && api.hurstFlat && api.hurstGuide) {
      const values = props.hurst.enabled ? hurstSeries(candles, props.hurst) : [];
      const up: { time: UTCTimestamp; value?: number }[] = [];
      const down: { time: UTCTimestamp; value?: number }[] = [];
      const flat: { time: UTCTimestamp; value?: number }[] = [];
      for (let i = 0; i < candles.length; i++) {
        const time = candles[i].time as UTCTimestamp;
        const value = values[i];
        if (value == null || !Number.isFinite(value)) {
          up.push({ time });
          down.push({ time });
          flat.push({ time });
          continue;
        }
        const regime = hurstRegime(value, props.hurst);
        up.push(regime === "trending" ? { time, value } : { time });
        down.push(regime === "mean-reverting" ? { time, value } : { time });
        flat.push(regime === "random" ? { time, value } : { time });
      }
      api.hurstGuide.setData(candles.map((candle, i) => {
        const value = values[i];
        const time = candle.time as UTCTimestamp;
        return value == null || !Number.isFinite(value) ? { time } : { time, value };
      }));
      api.hurstUp.setData(up);
      api.hurstDown.setData(down);
      api.hurstFlat.setData(flat);
    }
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
    // A REST refresh (setData) can be older than the latest live tick; re-apply the live bar on top.
    const liveKey = `${props.symbol}:${props.interval ?? ""}`;
    const live = liveBarRef.current;
    const baseLast = candles[candles.length - 1];
    if (live && live.key === liveKey && baseLast && props.liveTick && props.liveTick.symbol === props.symbol) {
      if (live.candle.time >= baseLast.time) {
        const merged = live.candle.time === baseLast.time ? mergeLive(baseLast, live.candle) : live.candle;
        liveBarRef.current = { key: liveKey, candle: merged };
        paintLive(api, merged, props);
      } else {
        liveBarRef.current = null;
      }
    } else if (live && live.key !== liveKey) {
      liveBarRef.current = null;
    }
    api.primitive.redraw();
  }, [props.candles, props.sma, props.ema, props.rsi, props.alerts, props.resetKey, props.symbol, props.bodyHighlight, props.hurst, customBarColors, jeremy, jeremyBarColors]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    try {
      syncCustom(api.custom, api.chart, api.candles, (api.rsi ? 1 : 0) + (api.hurstGuide ? 1 : 0), customItems);
    } catch (error) {
      // A broken custom indicator must never take the chart down.
      console.error("Custom indicator render failed", error);
    }
  }, [customItems, props.symbol, props.rsi != null]);

  useEffect(() => {
    const signature = JSON.stringify(customRuns.errors);
    if (signature === errorSigRef.current) return;
    errorSigRef.current = signature;
    propsRef.current.onCustomIndicatorErrors?.(customRuns.errors);
  }, [customRuns.errors]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    api.primitive.drawings = props.drawings;
    api.primitive.selectedId = props.selectedDrawingId;
    pinnedIdRef.current = props.selectedDrawingId;
    if (props.tool === "cursor") {
      api.primitive.placement = null;
      api.primitive.preview = null;
    }
    applyChartInteraction(api.chart, chartPanLocked(props.tool, props.selectedDrawingId) || gestureRef.current);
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
  const panLocked = chartPanLocked(props.tool, props.selectedDrawingId) || gestureLock;
  return (
    <div ref={rootRef} className={panLocked ? "chart chart-locked" : "chart"}>
      <div ref={hostRef} className="chart-canvas" />
      {props.hurst.enabled ? <HurstBadge candles={props.candles} prefs={props.hurst} /> : null}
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

function HurstBadge({ candles, prefs }: { candles: Candle[]; prefs: HurstPrefs }) {
  const verdict = latestHurstVerdict(candles, prefs);
  return (
    <div className="hurst-badge" data-regime={verdict.regime ?? "warmup"} role="status">
      {verdict.text}
    </div>
  );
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

/** Keep the REST bar's open/volume but take the live extremes and close. */
function mergeLive(base: Candle, live: Candle): Candle {
  if (live.time !== base.time) return live;
  return {
    ...base,
    high: Math.max(base.high, live.high),
    low: Math.min(base.low, live.low),
    close: live.close,
  };
}

function paintLive(api: ChartApi, candle: Candle, props: Props) {
  const bar: { time: UTCTimestamp; open: number; high: number; low: number; close: number; color?: string; wickColor?: string; borderColor?: string } = {
    time: candle.time as UTCTimestamp,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
  };
  if (props.bodyHighlight.enabled) {
    const color = bodyBarColor(candle, props.bodyHighlight.ranges);
    if (color) Object.assign(bar, { color, wickColor: color, borderColor: color });
  }
  if (props.jeremyZones.enabled && props.jeremyZones.highlightExplosive) {
    const hit = detectJeremyZones(
      props.candles.map((item, index, all) => (index === all.length - 1 && item.time === candle.time ? candle : item)),
      props.jeremyZones,
    ).barColors.at(-1);
    if (hit) Object.assign(bar, { color: hit, wickColor: hit, borderColor: hit });
  }
  try {
    api.candles.update(bar);
  } catch {
    // Lightweight Charts rejects an update older than the last bar; the next REST refresh repaints.
  }
}
