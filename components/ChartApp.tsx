"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertList } from "@/components/AlertList";
import { AlertPanel } from "@/components/AlertPanel";
import { BodyHighlighterDialog } from "@/components/BodyHighlighterDialog";
import { JeremyZonesDialog } from "@/components/JeremyZonesDialog";
import { HurstDialog } from "@/components/HurstDialog";
import { DrawingToolbar } from "@/components/drawings/DrawingToolbar";
import { ExplorePanel } from "@/components/ExplorePanel";
import { DesktopBottomBar } from "@/components/desktop/DesktopBottomBar";
import { DesktopHud, type HudIndicatorRow } from "@/components/desktop/DesktopHud";
import { DesktopNav, type DesktopView } from "@/components/desktop/DesktopNav";
import { ChartBar } from "@/components/mobile/ChartBar";
import { orderTimeframes } from "@/lib/mobileSlide";
import { ChartOverlay } from "@/components/mobile/ChartOverlay";
import { IndicatorsSheet, MoreSheet, SymbolSheet, TimeframeSheet, type IndicatorKey } from "@/components/mobile/ChartSheets";
import { monogram } from "@/components/mobile/shared";
import { useDrawings } from "@/components/drawings/useDrawings";
import { PriceChart } from "@/components/PriceChart";
import { PineStudioModal, type StudioDraft } from "@/components/indicators/PineStudioModal";
import { CustomIndicatorList, CustomIndicatorsPanel } from "@/components/indicators/CustomIndicatorList";
import type { CustomIndicator, CustomInputValues } from "@/lib/indicators/types";
import type { CustomIndicatorLegendItem } from "@/components/mobile/ChartOverlay";
import { ProfilePanel } from "@/components/ProfilePanel";
import { TimeframeBar } from "@/components/TimeframeBar";
import { SymbolOptions } from "@/components/SymbolOptions";
import { Watchlist } from "@/components/Watchlist";
import {
  chartKey,
  recallChart,
  recallChartPersistent,
  recallQuotes,
  recallQuotesPersistent,
  rememberChart,
  rememberQuotes,
  type ChartSnapshot,
} from "@/lib/chartMemory";
import { changePercent, formatIst, formatIstClock, formatPercent } from "@/lib/format";
import { indicatorSeries } from "@/lib/indicators";
import { mergeCandles } from "@/lib/mergeCandles";
import { SYMBOLS, formatPair, formatPrice, getInstrument, normalizePair } from "@/lib/pairs";
import {
  DEFAULT_FAVOURITES,
  DEFAULT_INDICATORS,
  type Alert,
  type AlertEvent,
  type Alignment,
  type Candle,
  type Direction,
  type IndicatorPrefs,
  type Quote,
  type RepeatMode,
} from "@/lib/types";
import type { Watchlist as WatchlistRecord } from "@/lib/watchlists";
import {
  TwelveDataWsClient,
  selectWsSymbols,
  type LiveTick,
  type WsStatus,
} from "@/lib/live/twelveDataWs";

type CandlePage = {
  candles: Candle[];
  hasMore: boolean;
  provider: string;
  alignment: Alignment;
  source: string;
  baseInterval: string;
  warning?: string;
  error?: string;
};

type Settings = {
  favourites: string[];
  lastSymbol: string;
  lastInterval: string;
  indicators: IndicatorPrefs;
  webhookUrl: string;
};

type SidePanel = "watch" | "alerts";
type MobileTab = "watch" | "chart" | "alerts" | "explore" | "profile";
type MobileSheet = "symbol" | "timeframe" | "indicators" | "more";

const PANEL_KEY = "ajay-fx.panel";
const WIDTH_KEY = "ajay-fx.panelWidth";
const LIST_KEY = "ajay-fx.watchlist";
const DOCK_MIN = 240;
const DOCK_MAX = 560;

function clampDockWidth(value: number): number {
  const room = typeof window === "undefined" ? DOCK_MAX : Math.max(DOCK_MIN, window.innerWidth - 400);
  return Math.round(Math.min(DOCK_MAX, room, Math.max(DOCK_MIN, value)));
}

export function ChartApp() {
  const [ready, setReady] = useState(false);
  const [symbol, setSymbol] = useState("EURUSD");
  const [interval, setInterval] = useState("1h");
  const [favourites, setFavourites] = useState<string[]>(DEFAULT_FAVOURITES);
  const [indicators, setIndicators] = useState<IndicatorPrefs>(DEFAULT_INDICATORS);
  const [bodyOpen, setBodyOpen] = useState(false);
  const [zonesOpen, setZonesOpen] = useState(false);
  const [hurstOpen, setHurstOpen] = useState(false);
  // Desktop (>= 768px) view overlay; separate from the mobile `tab`.
  const [deskView, setDeskView] = useState<DesktopView>("chart");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [quotes, setQuotes] = useState<Quote[]>(() => recallQuotes());
  const [candles, setCandles] = useState<Candle[]>([]);
  const [loadedKey, setLoadedKey] = useState("");
  const [page, setPage] = useState<Pick<CandlePage, "provider" | "alignment" | "source" | "baseInterval">>({
    provider: "",
    alignment: "utc-epoch",
    source: "",
    baseInterval: "",
  });
  const [hasMore, setHasMore] = useState(true);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [events, setEvents] = useState<AlertEvent[]>([]);
  const [crosshair, setCrosshair] = useState<Candle | null>(null);
  const [error, setError] = useState("");
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [price, setPrice] = useState("");
  const [direction, setDirection] = useState<Direction>("up");
  const [repeatMode, setRepeatMode] = useState<RepeatMode>("once");
  const [placeArmed, setPlaceArmed] = useState(false);
  const [checking, setChecking] = useState(false);
  const [clock, setClock] = useState("");
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [pseudoFs, setPseudoFs] = useState(false);
  const [nativeFs, setNativeFs] = useState(false);
  const [panel, setPanel] = useState<SidePanel | null>(null);
  const [dockWidth, setDockWidth] = useState(320);
  const [tab, setTab] = useState<MobileTab>("chart");
  const [sheet, setSheet] = useState<MobileSheet | null>(null);
  const [drawOpen, setDrawOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Custom indicators (M4B)
  const [customIndicators, setCustomIndicators] = useState<CustomIndicator[]>([]);
  const [customLoading, setCustomLoading] = useState(true);
  const [customWarning, setCustomWarning] = useState("");
  const [customErrors, setCustomErrors] = useState<Record<string, string>>({});
  const [previewIndicator, setPreviewIndicator] = useState<CustomIndicator | null>(null);
  const [studio, setStudio] = useState<{ editing: CustomIndicator | null } | null>(null);
  const [customPanelOpen, setCustomPanelOpen] = useState(false);
  const [studioHidden, setStudioHidden] = useState(false);
  const [resetN, setResetN] = useState(0);
  const [symbolReq, setSymbolReq] = useState(0);
  const [deskGrid, setDeskGrid] = useState(false);
  const [toast, setToast] = useState("");
  const [scrolledBack, setScrolledBack] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [recentSymbols, setRecentSymbols] = useState<string[]>([]);
  const placingFromSheet = useRef(false);
  const [lists, setLists] = useState<WatchlistRecord[]>([]);
  const [activeListId, setActiveListId] = useState<number | null>(null);
  const [listsReady, setListsReady] = useState(false);
  const activeListIdRef = useRef<number | null>(null);
  const listsRef = useRef<WatchlistRecord[]>([]);
  const writeChain = useRef(Promise.resolve());
  const stageRef = useRef<HTMLElement>(null);
  const deskRef = useRef<HTMLDivElement>(null);
  const dockWidthRef = useRef(320);
  const resizing = useRef(false);
  const loadingOlder = useRef(false);
  const seenEvents = useRef(new Set<number>());
  const hydrated = useRef(false);
  // Twelve Data live WebSocket
  const [wsConfig, setWsConfig] = useState<{ enabled: boolean; apiKey: string; maxSymbols: number } | null>(null);
  const [wsStatus, setWsStatus] = useState<WsStatus>("disabled");
  const [liveTicks, setLiveTicks] = useState<Record<string, LiveTick>>({});
  const [liveCandle, setLiveCandle] = useState<{ key: string; candle: Candle } | null>(null);
  const wsClientRef = useRef<TwelveDataWsClient | null>(null);
  const pendingTicks = useRef<Record<string, LiveTick>>({});
  const tickFlushTimer = useRef(0);

  const loadCandles = useCallback(async (nextSymbol: string, nextInterval: string, before?: number, after?: number) => {
    const params = new URLSearchParams({ symbol: nextSymbol, interval: nextInterval });
    if (before != null) params.set("before", String(before));
    if (after != null) params.set("after", String(after));
    const response = await fetch(`/api/candles?${params}`);
    const body = (await response.json()) as CandlePage;
    if (!response.ok) throw new Error(body.error || "Could not load candles.");
    return body;
  }, []);

  const refreshQuotes = useCallback(async (focus: string) => {
    const response = await fetch(`/api/quotes?focus=${focus}`);
    const body = (await response.json()) as { quotes?: Quote[]; error?: string };
    if (body.quotes) {
      rememberQuotes(body.quotes);
      setQuotes(recallQuotes());
    }
  }, []);

  const refreshAlerts = useCallback(async () => {
    const response = await fetch("/api/alerts");
    const body = (await response.json()) as { alerts: Alert[] };
    setAlerts(body.alerts || []);
  }, []);

  const refreshEvents = useCallback(async (notify: boolean) => {
    const response = await fetch("/api/alerts/fired");
    const body = (await response.json()) as { events: AlertEvent[] };
    const events = body.events || [];
    setEvents(events);
    if (!notify || typeof Notification === "undefined" || Notification.permission !== "granted") {
      for (const event of events) seenEvents.current.add(event.id);
      return;
    }
    for (const event of events) {
      if (seenEvents.current.has(event.id)) continue;
      seenEvents.current.add(event.id);
      new Notification(`${formatPair(event.symbol)} crossed ${event.direction}`, {
        body: `${formatPrice(event.symbol, event.level)} · last ${formatPrice(event.symbol, event.price)}`,
      });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const response = await fetch("/api/settings");
      const settings = (await response.json()) as Settings;
      if (cancelled) return;
      const fromNotification = normalizePair(new URLSearchParams(window.location.search).get("symbol") || "");
      setSymbol(fromNotification || settings.lastSymbol || "EURUSD");
      setInterval(settings.lastInterval || "1h");
      setFavourites(settings.favourites?.length ? settings.favourites : DEFAULT_FAVOURITES);
      setIndicators({
        ...DEFAULT_INDICATORS,
        ...(settings.indicators || {}),
        body: settings.indicators?.body ?? DEFAULT_INDICATORS.body,
        zones: { ...DEFAULT_INDICATORS.zones, ...(settings.indicators?.zones ?? {}) },
        hurst: { ...DEFAULT_INDICATORS.hurst, ...(settings.indicators?.hurst ?? {}) },
      });
      setWebhookUrl(settings.webhookUrl || "");
      setReady(true);
      hydrated.current = true;
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    void recallQuotesPersistent().then((saved) => {
      if (saved.length) setQuotes((current) => (current.length ? current : saved));
    });
  }, []);

  useEffect(() => {
    if (!ready) return;
    const key = chartKey(symbol, interval);
    let cancelled = false;
    setError("");
    const cached = recallChart(key);
    if (cached) {
      showSnapshot(cached);
    } else {
      setLoadedKey(key);
      setCandles([]);
      setHasMore(true);
    }
    (async () => {
      let known = cached ?? (await recallChartPersistent(key));
      if (cancelled) return;
      if (known && !cached) showSnapshot(known);
      try {
        const last = known?.candles.at(-1)?.time;
        const next = last != null ? await loadCandles(symbol, interval, undefined, last) : await loadCandles(symbol, interval);
        if (cancelled) return;
        const snapshot: ChartSnapshot = {
          candles: known ? mergeCandles(known.candles, next.candles) : next.candles,
          hasMore: known ? known.hasMore : next.hasMore,
          provider: next.provider,
          alignment: next.alignment,
          source: next.source,
          baseInterval: next.baseInterval,
          updatedAt: Date.now(),
        };
        rememberChart(key, snapshot);
        showSnapshot(snapshot);
        if (next.warning) setError(next.warning);
      } catch (err) {
        if (!cancelled && !known) setError(err instanceof Error ? err.message : "Could not load candles.");
      } finally {
        if (!cancelled) setSwitching(false);
      }
    })();
    void refreshQuotes(symbol);
    return () => {
      cancelled = true;
    };

    function showSnapshot(snapshot: ChartSnapshot) {
      setLoadedKey(key);
      setCandles(snapshot.candles);
      setHasMore(snapshot.hasMore);
      setPage(snapshot);
      setUpdatedAt(snapshot.updatedAt);
    }
  }, [ready, symbol, interval, loadCandles, refreshQuotes]);

  useEffect(() => {
    if (!ready) return;
    void refreshAlerts();
    void refreshEvents(false);
  }, [ready, refreshAlerts, refreshEvents]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/indicators");
        const body = (await response.json()) as { indicators?: CustomIndicator[]; warning?: string; error?: string };
        if (cancelled) return;
        if (!response.ok) throw new Error(body.error || "Could not load custom indicators.");
        setCustomIndicators(body.indicators ?? []);
        setCustomWarning(body.warning ?? "");
      } catch (err) {
        if (!cancelled) setCustomWarning(err instanceof Error ? err.message : "Could not load custom indicators.");
      } finally {
        if (!cancelled) setCustomLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/watchlists");
        const body = (await response.json()) as { lists?: WatchlistRecord[]; error?: string };
        if (cancelled) return;
        if (!response.ok) throw new Error(body.error || "Could not load watchlists.");
        const saved = Number(localStorage.getItem(LIST_KEY));
        applyLists(body.lists ?? [], Number.isInteger(saved) && saved > 0 ? saved : null);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load watchlists.");
      } finally {
        if (!cancelled) setListsReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    const refresh = () => {
      // Pause REST polling while the tab/app is hidden (mobile battery, provider rate limits).
      if (document.visibilityState === "hidden") return;
      void refreshQuotes(symbol);
      void refreshEvents(true);
      void loadCandles(symbol, interval, undefined, recallChart(chartKey(symbol, interval))?.candles.at(-1)?.time)
        .then((next) => {
          const key = chartKey(symbol, interval);
          const previous = recallChart(key);
          const snapshot: ChartSnapshot = {
            candles: mergeCandles(previous?.candles ?? [], next.candles),
            hasMore: previous?.hasMore ?? next.hasMore,
            provider: next.provider || previous?.provider || "",
            alignment: next.alignment || previous?.alignment || "utc-epoch",
            source: next.source || previous?.source || "",
            baseInterval: next.baseInterval || previous?.baseInterval || "",
            updatedAt: Date.now(),
          };
          rememberChart(key, snapshot);
          setCandles(snapshot.candles);
          setPage(snapshot);
          setUpdatedAt(snapshot.updatedAt);
        })
        .catch(() => undefined);
    };
    const id = window.setInterval(refresh, 5_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [ready, symbol, interval, loadCandles, refreshQuotes, refreshEvents]);

  useEffect(() => {
    const id = window.setInterval(() => setClock(formatIstClock()), 1000);
    setClock(formatIstClock());
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem(PANEL_KEY);
    if (saved === "watch" || saved === "alerts") setPanel(saved);
    const savedWidth = Number(localStorage.getItem(WIDTH_KEY));
    if (Number.isFinite(savedWidth) && savedWidth > 0) {
      const next = clampDockWidth(savedWidth);
      dockWidthRef.current = next;
      setDockWidth(next);
    }
  }, []);

  useEffect(() => {
    if (resizing.current) return;
    deskRef.current?.style.setProperty("--dock-w", `${dockWidth}px`);
  }, [dockWidth]);

  useEffect(() => {
    const onResize = () => {
      if (resizing.current) return;
      const next = clampDockWidth(dockWidthRef.current);
      if (next === dockWidthRef.current) return;
      dockWidthRef.current = next;
      setDockWidth(next);
      localStorage.setItem(WIDTH_KEY, String(next));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!hydrated.current) return;
    const handle = window.setTimeout(() => {
      void fetch("/api/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ favourites, lastSymbol: symbol, lastInterval: interval, indicators }),
      });
    }, 400);
    return () => window.clearTimeout(handle);
  }, [favourites, symbol, interval, indicators]);

  const loadOlder = useCallback(() => {
    const series = recallChart(chartKey(symbol, interval));
    if (!series?.hasMore || loadingOlder.current || series.candles.length === 0) return;
    loadingOlder.current = true;
    setLoadingHistory(true);
    const before = series.candles[0].time;
    void loadCandles(symbol, interval, before)
      .then((next) => {
        const key = chartKey(symbol, interval);
        const previous = recallChart(key);
        const merged = mergeCandles(next.candles, previous?.candles ?? []);
        const hasMoreNext = merged.length === (previous?.candles.length ?? 0) ? false : next.hasMore;
        rememberChart(key, {
          candles: merged,
          hasMore: hasMoreNext,
          provider: next.provider || previous?.provider || "",
          alignment: next.alignment || previous?.alignment || "utc-epoch",
          source: next.source || previous?.source || "",
          baseInterval: next.baseInterval || previous?.baseInterval || "",
          updatedAt: Date.now(),
        });
        setLoadedKey(key);
        setCandles(merged);
        setHasMore(hasMoreNext);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load older candles."))
      .finally(() => {
        loadingOlder.current = false;
        setLoadingHistory(false);
      });
  }, [interval, loadCandles, symbol]);

  useEffect(() => {
    if (!ready || candles.length === 0) return;
    let cancelled = false;
    let timer = 0;
    const pending = SYMBOLS.filter((pair) => pair !== symbol);
    let index = 0;
    const step = () => {
      if (cancelled || index >= pending.length) return;
      const pair = pending[index];
      index += 1;
      const key = chartKey(pair, interval);
      const hit = recallChart(key);
      if (hit && Date.now() - hit.updatedAt < 45_000) {
        timer = window.setTimeout(step, 250);
        return;
      }
      const after = hit?.candles.at(-1)?.time;
      void loadCandles(pair, interval, undefined, after)
        .then((next) => {
          if (cancelled) return;
          const latest = recallChart(key) ?? hit;
          rememberChart(key, {
            candles: latest ? mergeCandles(latest.candles, next.candles) : next.candles,
            hasMore: latest ? latest.hasMore : next.hasMore,
            provider: next.provider,
            alignment: next.alignment,
            source: next.source,
            baseInterval: next.baseInterval,
            updatedAt: Date.now(),
          });
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) timer = window.setTimeout(step, 1500);
        });
    };
    timer = window.setTimeout(step, 1000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [ready, symbol, interval, candles.length > 0, loadCandles]);


  // Fetch the WS config once (session-protected; key never cached).
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    fetch("/api/ws-config", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as { enabled?: boolean; apiKey?: string; maxSymbols?: number };
      })
      .then((body) => {
        if (cancelled) return;
        if (body?.enabled && body.apiKey) {
          setWsConfig({ enabled: true, apiKey: body.apiKey, maxSymbols: body.maxSymbols || 8 });
        } else {
          setWsConfig({ enabled: false, apiKey: "", maxSymbols: 0 });
        }
      })
      .catch(() => {
        if (!cancelled) setWsConfig({ enabled: false, apiKey: "", maxSymbols: 0 });
      });
    return () => {
      cancelled = true;
    };
  }, [ready]);

  useEffect(() => {
    if (!wsConfig?.enabled) return;
    const client = new TwelveDataWsClient({
      apiKey: wsConfig.apiKey,
      maxSymbols: wsConfig.maxSymbols,
      appSymbols: SYMBOLS,
      onStatus: setWsStatus,
      onTick: (tick) => {
        pendingTicks.current[tick.symbol] = tick;
        if (tickFlushTimer.current) return;
        // Batch ticks (~4 updates/sec) so mobile stays smooth.
        tickFlushTimer.current = window.setTimeout(() => {
          tickFlushTimer.current = 0;
          const batch = pendingTicks.current;
          pendingTicks.current = {};
          setLiveTicks((current) => ({ ...current, ...batch }));
        }, 250);
      },
    });
    wsClientRef.current = client;
    client.start();
    return () => {
      client.stop();
      wsClientRef.current = null;
      if (tickFlushTimer.current) window.clearTimeout(tickFlushTimer.current);
      tickFlushTimer.current = 0;
    };
  }, [wsConfig]);

  const watchlistSymbols = useMemo(() => {
    const list = lists.find((item) => item.id === activeListId) ?? lists[0];
    return list?.symbols ?? [];
  }, [lists, activeListId]);
  const wsSymbols = useMemo(
    () => (wsConfig?.enabled ? selectWsSymbols(symbol, watchlistSymbols, wsConfig.maxSymbols) : []),
    [wsConfig, symbol, watchlistSymbols],
  );
  const wsSymbolsKey = wsSymbols.join(",");
  useEffect(() => {
    wsClientRef.current?.setSymbols(wsSymbolsKey ? wsSymbolsKey.split(",") : []);
  }, [wsSymbolsKey, wsConfig]);

  const viewKey = chartKey(symbol, interval);
  const painted = loadedKey === viewKey ? candles : (recallChart(viewKey)?.candles ?? []);

  const lines = useMemo(() => indicatorSeries(painted, {
    sma: indicators.sma ? indicators.smaLength : undefined,
    ema: indicators.ema ? indicators.emaLength : undefined,
    rsi: indicators.rsi ? indicators.rsiLength : undefined,
  }), [painted, indicators]);

  const instrument = getInstrument(symbol);
  const liveQuotes = useMemo(() => {
    if (wsStatus !== "connected") return quotes;
    // Only overlay symbols that currently hold a WS slot; others keep the REST quote.
    const slots = new Set(wsSymbols);
    const keys = Object.keys(liveTicks).filter((key) => slots.has(key));
    if (!keys.length) return quotes;
    const next = quotes.map((item) => {
      const tick = liveTicks[item.symbol];
      return tick ? { ...item, price: tick.price, time: tick.time } : item;
    });
    for (const key of keys) {
      if (!next.some((item) => item.symbol === key)) {
        const tick = liveTicks[key];
        next.push({ symbol: key, price: tick.price, previousClose: null, time: tick.time });
      }
    }
    return next;
  }, [quotes, liveTicks, wsStatus, wsSymbols]);
  const quote = liveQuotes.find((item) => item.symbol === symbol);
  const last = painted[painted.length - 1];
  const liveKey = `${symbol}:${interval}`;
  const liveLast =
    liveCandle && liveCandle.key === liveKey && last && liveCandle.candle.time >= last.time ? liveCandle.candle : null;
  const shown = crosshair ?? liveLast ?? last ?? null;
  const change = quote ? changePercent(quote.price, quote.previousClose) : null;
  const showVolume = painted.some((candle) => candle.volume != null && candle.volume > 0);
  const previousClose = quote?.previousClose;
  const move = quote && typeof previousClose === "number" ? quote.price - previousClose : null;
  const changeText =
    move != null && change != null ? `${move >= 0 ? "+" : "−"}${formatPrice(symbol, Math.abs(move))} (${formatPercent(change)})` : "";
  const legend = [
    ...(showVolume ? ["Vol"] : []),
    ...(indicators.sma ? [`SMA ${indicators.smaLength}`] : []),
    ...(indicators.ema ? [`EMA ${indicators.emaLength}`] : []),
    ...(indicators.rsi ? [`RSI ${indicators.rsiLength}`] : []),
    ...(indicators.body.enabled ? ["Body %"] : []),
    ...(indicators.zones.enabled ? ["S/D"] : []),
    ...(indicators.hurst.enabled ? ["Hurst"] : []),
  ];
  const ohlc = crosshair
    ? {
        time: formatIst(crosshair.time),
        open: formatPrice(symbol, crosshair.open),
        high: formatPrice(symbol, crosshair.high),
        low: formatPrice(symbol, crosshair.low),
        close: formatPrice(symbol, crosshair.close),
        volume: showVolume && crosshair.volume != null ? String(crosshair.volume) : undefined,
      }
    : null;
  const live = wsStatus === "connected" || (updatedAt != null && Date.now() - updatedAt < 90_000);
  const customLegend: CustomIndicatorLegendItem[] = [
    ...customIndicators
      .filter((item) => item.enabled)
      .map((item) => ({ id: String(item.id), name: item.name, ...(customErrors[String(item.id)] ? { error: customErrors[String(item.id)] } : {}) })),
    ...(previewIndicator ? [{ id: "preview", name: `${previewIndicator.name} (preview)`, ...(customErrors.preview ? { error: customErrors.preview } : {}) }] : []),
  ];

  // Desktop HUD rows (M2): built-ins first, then enabled custom indicators, then the preview.
  const hudRows: HudIndicatorRow[] = [
    ...(["sma", "ema", "rsi"] as const)
      .filter((key) => indicators[key])
      .map((key) => ({
        key,
        label: `${key.toUpperCase()} ${indicators[`${key}Length` as "smaLength" | "emaLength" | "rsiLength"]}`,
        onToggleVisible: () => toggleIndicator(key, false),
        onSettings: () => setDeskView("indicators"),
        onRemove: () => toggleIndicator(key, false),
      })),
    ...(indicators.body.enabled
      ? [
          {
            key: "body",
            label: "Body %",
            onToggleVisible: () => toggleIndicator("body", false),
            onSettings: () => setBodyOpen(true),
            onRemove: () => toggleIndicator("body", false),
          },
        ]
      : []),
    ...(indicators.zones.enabled
      ? [
          {
            key: "zones",
            label: "Jeremy S/D",
            onToggleVisible: () => toggleIndicator("zones", false),
            onSettings: () => setZonesOpen(true),
            onRemove: () => toggleIndicator("zones", false),
          },
        ]
      : []),
    ...(indicators.hurst.enabled
      ? [
          {
            key: "hurst",
            label: "Hurst",
            onToggleVisible: () => toggleIndicator("hurst", false),
            onSettings: () => setHurstOpen(true),
            onRemove: () => toggleIndicator("hurst", false),
          },
        ]
      : []),
    ...customIndicators
      .filter((item) => item.enabled)
      .map((item) => ({
        key: `custom:${item.id}`,
        label: item.name,
        ...(customErrors[String(item.id)] ? { error: customErrors[String(item.id)] } : {}),
        onToggleVisible: () => void patchCustom(item, { enabled: false }).then((message) => { if (message) setToast(message); }),
        onSettings: () => setStudio({ editing: item }),
        onRemove: () => void patchCustom(item, { enabled: false }).then((message) => { if (message) setToast(message); }),
      })),
    ...(previewIndicator
      ? [
          {
            key: "preview",
            label: `${previewIndicator.name} (preview)`,
            ...(customErrors.preview ? { error: customErrors.preview } : {}),
          },
        ]
      : []),
  ];

  async function createAlertAt(level: number) {
    if (!(level > 0)) return;
    setError("");
    const response = await fetch("/api/alerts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ symbol, price: level, direction: "either", repeatMode: "once" }),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(body.error || "Could not create the alert.");
      return;
    }
    await refreshAlerts();
  }

  const drawings = useDrawings(symbol, createAlertAt);

  useEffect(() => {
    if (drawings.selectedId != null) setDrawOpen(true);
  }, [drawings.selectedId]);

  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("ajayfx.recent.symbols.v1") || "[]");
      if (Array.isArray(raw)) setRecentSymbols(raw.filter((s): s is string => typeof s === "string").slice(0, 5));
    } catch {}
  }, []);

  useEffect(() => {
    if (!symbol) return;
    setRecentSymbols((prev) => {
      const next = [symbol, ...prev.filter((s) => s !== symbol)].slice(0, 5);
      try { localStorage.setItem("ajayfx.recent.symbols.v1", JSON.stringify(next)); } catch {}
      return next;
    });
  }, [symbol]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(""), 2200);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Pencil: open the Drawings picker; with the bar already up and the picker closed, reopen it; otherwise leave drawing mode.
  function toggleDraw() {
    if (!drawOpen) {
      setDrawOpen(true);
      setPickerOpen(true);
    } else if (!pickerOpen) {
      setPickerOpen(true);
    } else {
      drawings.setTool("cursor");
      setPickerOpen(false);
      setDrawOpen(false);
    }
  }

  function openMore() {
    const liveVal = quote?.price ?? last?.close;
    if (liveVal != null) setPrice(formatPrice(symbol, liveVal));
    setSheet("more");
  }

  function cancelPlace() {
    setPlaceArmed(false);
    if (placingFromSheet.current) {
      placingFromSheet.current = false;
      setSheet("more");
    }
  }

  function toggleIndicator(key: IndicatorKey, on: boolean) {
    if (key === "body") setIndicators({ ...indicators, body: { ...indicators.body, enabled: on } });
    else if (key === "zones") setIndicators({ ...indicators, zones: { ...indicators.zones, enabled: on } });
    else if (key === "hurst") setIndicators({ ...indicators, hurst: { ...indicators.hurst, enabled: on } });
    else if (key === "sma") setIndicators({ ...indicators, sma: on });
    else if (key === "ema") setIndicators({ ...indicators, ema: on });
    else setIndicators({ ...indicators, rsi: on });
  }

  function setIndicatorLength(key: "sma" | "ema" | "rsi", length: number) {
    if (key === "sma") setIndicators({ ...indicators, smaLength: length });
    else if (key === "ema") setIndicators({ ...indicators, emaLength: length });
    else setIndicators({ ...indicators, rsiLength: length });
  }

  async function createAlert(): Promise<boolean> {
    const level = Number(price);
    if (!(level > 0)) {
      setError("Type a price, or place it on the chart.");
      return false;
    }
    setError("");
    const response = await fetch("/api/alerts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ symbol, price: level, direction, repeatMode }),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(body.error || "Could not create the alert.");
      return false;
    }
    setPlaceArmed(false);
    await refreshAlerts();
    return true;
  }

  async function updateAlert(id: number, patch: Partial<Alert>) {
    setAlerts((current) => current.map((alert) => (alert.id === id ? { ...alert, ...patch } : alert)));
    const response = await fetch(`/api/alerts/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!response.ok) await refreshAlerts();
  }

  async function deleteAlert(id: number) {
    setAlerts((current) => current.filter((alert) => alert.id !== id));
    await fetch(`/api/alerts/${id}`, { method: "DELETE" });
    await refreshAlerts();
  }

  async function saveWebhook(url: string) {
    setWebhookUrl(url);
    const response = await fetch("/api/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ webhookUrl: url }),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) setError(body.error || "Could not save the webhook.");
  }

  async function checkNow() {
    setChecking(true);
    const response = await fetch("/api/alerts/evaluate", { method: "POST" });
    setChecking(false);
    if (!response.ok) {
      setError("Alert check failed.");
      return;
    }
    await refreshAlerts();
    await refreshEvents(true);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const fullscreen = nativeFs || pseudoFs;

  useEffect(() => {
    const sync = () => {
      const stage = stageRef.current;
      const active = document.fullscreenElement === stage || webkitFullscreenElement() === stage;
      setNativeFs(Boolean(active));
    };
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("webkitfullscreenchange", sync);
    };
  }, []);

  useEffect(() => {
    if (!pseudoFs) return;
    document.body.classList.add("chart-fs-lock");
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) setPseudoFs(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.classList.remove("chart-fs-lock");
      window.removeEventListener("keydown", onKey);
    };
  }, [pseudoFs]);

  async function toggleFullscreen() {
    const stage = stageRef.current;
    if (!stage) return;
    if (fullscreen) {
      if (document.fullscreenElement) await document.exitFullscreen();
      const webkitExit = (document as Document & { webkitExitFullscreen?: () => void }).webkitExitFullscreen;
      webkitExit?.();
      setPseudoFs(false);
      return;
    }
    const ios = isIos();
    const request =
      stage.requestFullscreen?.bind(stage) ||
      (stage as HTMLElement & { webkitRequestFullscreen?: () => void | Promise<void> }).webkitRequestFullscreen?.bind(stage);
    if (!ios && request) {
      try {
        await request();
        return;
      } catch {
        setPseudoFs(true);
        return;
      }
    }
    setPseudoFs(true);
  }

  function selectSymbol(next: string) {
    setSymbol(next);
    if (window.matchMedia("(max-width: 767px)").matches) setTab("chart");
  }

  function rememberList(id: number) {
    activeListIdRef.current = id;
    setActiveListId(id);
    localStorage.setItem(LIST_KEY, String(id));
  }

  function applyLists(next: WatchlistRecord[], prefer: number | null) {
    listsRef.current = next;
    setLists(next);
    const pick = next.find((list) => list.id === prefer) ?? next[0];
    if (pick) rememberList(pick.id);
  }

  function enqueueListWrite(task: () => Promise<void>) {
    writeChain.current = writeChain.current.then(task, task);
  }

  async function writeList(url: string, method: string, payload?: Record<string, unknown>) {
    const response = await fetch(url, {
      method,
      headers: payload ? { "content-type": "application/json" } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
    });
    const body = (await response.json().catch(() => null)) as { lists?: WatchlistRecord[]; list?: WatchlistRecord; error?: string } | null;
    if (!response.ok || !body) {
      setError(body?.error || "Could not update the watchlist.");
      return;
    }
    applyLists(body.lists ?? [], body.list?.id ?? activeListIdRef.current);
  }

  function addSymbol(symbol: string) {
    enqueueListWrite(async () => {
      const list = listsRef.current.find((item) => item.id === activeListIdRef.current);
      if (!list || list.symbols.includes(symbol)) return;
      await writeList(`/api/watchlists/${list.id}`, "PATCH", { symbols: [...list.symbols, symbol] });
    });
  }

  function removeSymbol(symbol: string) {
    enqueueListWrite(async () => {
      const list = listsRef.current.find((item) => item.id === activeListIdRef.current);
      if (!list) return;
      await writeList(`/api/watchlists/${list.id}`, "PATCH", { symbols: list.symbols.filter((item) => item !== symbol) });
    });
  }

  function togglePanel(next: SidePanel) {
    setPanel((current) => {
      const value = current === next ? null : next;
      localStorage.setItem(PANEL_KEY, value ?? "");
      return value;
    });
  }

  function startResize(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    const desk = deskRef.current;
    if (!desk) return;
    const startX = event.clientX;
    const startW = dockWidthRef.current;
    resizing.current = true;
    handle.setPointerCapture(event.pointerId);
    document.body.classList.add("is-resizing");
    const apply = (clientX: number) => {
      const next = clampDockWidth(startW + startX - clientX);
      dockWidthRef.current = next;
      desk.style.setProperty("--dock-w", `${next}px`);
    };
    const move = (ev: PointerEvent) => apply(ev.clientX);
    const finish = (ev: PointerEvent) => {
      apply(ev.clientX);
      resizing.current = false;
      document.body.classList.remove("is-resizing");
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("pointercancel", finish);
      const next = dockWidthRef.current;
      setDockWidth(next);
      localStorage.setItem(WIDTH_KEY, String(next));
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", finish);
    handle.addEventListener("pointercancel", finish);
  }

  const alignment =
    page.alignment === "forex-day"
      ? "Forex day opens 17:00 New York"
      : page.alignment === "forex-week"
        ? "Forex week opens Sunday 17:00 New York"
        : "UTC buckets";

  // ---- Custom indicators (M4B) ----
  async function customRequest(url: string, method: string, payload?: unknown): Promise<{ ok: boolean; body: { indicator?: CustomIndicator; warnings?: string[]; error?: string } }> {
    try {
      const response = await fetch(url, {
        method,
        ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }),
      });
      const body = (await response.json().catch(() => ({}))) as { indicator?: CustomIndicator; warnings?: string[]; error?: string };
      return { ok: response.ok, body };
    } catch {
      return { ok: false, body: { error: "Network error. Please try again." } };
    }
  }

  async function saveStudio(draft: StudioDraft, id: number | null): Promise<string | null> {
    const payload = {
      name: draft.name,
      overlay: draft.overlay,
      pineSource: draft.pineSource,
      code: draft.code,
      inputs: draft.inputs,
      values: draft.values,
    };
    const { ok, body } = id == null
      ? await customRequest("/api/indicators", "POST", { ...payload, enabled: true })
      : await customRequest(`/api/indicators/${id}`, "PUT", payload);
    if (!ok || !body.indicator) return body.error || "Could not save the indicator.";
    const saved = body.indicator;
    setCustomIndicators((prev) => (id == null ? [...prev, saved] : prev.map((item) => (item.id === saved.id ? saved : item))));
    setPreviewIndicator(null);
    setStudio(null);
    setStudioHidden(false);
    setToast(body.warnings?.length ? `Saved with warning: ${body.warnings[0]}` : `Saved · ${saved.name}`);
    return null;
  }

  async function patchCustom(indicator: CustomIndicator, patch: Record<string, unknown>): Promise<string | null> {
    const { ok, body } = await customRequest(`/api/indicators/${indicator.id}`, "PUT", patch);
    if (!ok || !body.indicator) return body.error || "Could not update the indicator.";
    const saved = body.indicator;
    setCustomIndicators((prev) => prev.map((item) => (item.id === saved.id ? saved : item)));
    return null;
  }

  async function deleteCustom(indicator: CustomIndicator): Promise<void> {
    const { ok, body } = await customRequest(`/api/indicators/${indicator.id}`, "DELETE");
    if (!ok) {
      setToast(body.error || "Could not delete the indicator.");
      return;
    }
    setCustomIndicators((prev) => prev.filter((item) => item.id !== indicator.id));
    if (previewIndicator && previewIndicator.id === indicator.id) setPreviewIndicator(null);
  }

  const customListProps = {
    indicators: customIndicators,
    errors: customErrors,
    loading: customLoading,
    warning: customWarning,
    onNew: () => {
      setSheet(null);
      setCustomPanelOpen(false);
      setStudio({ editing: null });
    },
    onToggle: (indicator: CustomIndicator, enabled: boolean) => {
      void patchCustom(indicator, { enabled }).then((message) => {
        if (message) setToast(message);
      });
    },
    onSaveValues: (indicator: CustomIndicator, values: CustomInputValues) => patchCustom(indicator, { values }),
    onEdit: (indicator: CustomIndicator) => {
      setSheet(null);
      setCustomPanelOpen(false);
      setStudio({ editing: indicator });
    },
    onDelete: deleteCustom,
  };

  // Desktop keyboard shortcuts (>= 768px). One capture-phase listener so Escape is
  // consumed in a fixed order (popover -> alert placement -> overlay) before the
  // pseudo-fullscreen handler sees it (that one skips defaultPrevented events).
  const shortcutRef = useRef({ blocked: false, placeArmed: false, deskView: "chart" as DesktopView, cancelPlace, toggleFullscreen });
  shortcutRef.current = { blocked: Boolean(studio) || bodyOpen || zonesOpen || hurstOpen || customPanelOpen, placeArmed, deskView, cancelPlace, toggleFullscreen };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!window.matchMedia("(min-width: 768px)").matches) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      const inField = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(target?.isContentEditable);
      if (inField && !(event.key === "Escape" && document.querySelector(".d-pop"))) return;
      const cur = shortcutRef.current;
      if (cur.blocked) return;
      if (event.key === "Escape") {
        if (document.querySelector(".d-pop")) {
          // The popover closes itself on this same keypress; just keep everything else open.
          event.preventDefault();
        } else if (cur.placeArmed) {
          event.preventDefault();
          cur.cancelPlace();
        } else if (cur.deskView !== "chart") {
          event.preventDefault();
          setDeskView("chart");
        }
        return;
      }
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === "KeyR") {
        event.preventDefault();
        setResetN((n) => n + 1);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const toggleView = (view: DesktopView) => setDeskView((current) => (current === view ? "chart" : view));
      switch (event.key.toLowerCase()) {
        case "/":
          event.preventDefault();
          setSymbolReq((n) => n + 1);
          break;
        case "w":
          toggleView("watch");
          break;
        case "a":
          toggleView("alerts");
          break;
        case "i":
          toggleView("indicators");
          break;
        case "f":
          void cur.toggleFullscreen();
          break;
        default:
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  return (
    <div ref={deskRef} className="desk" data-panel={panel ?? "none"} data-tab={tab} data-draw={drawOpen ? "on" : "off"} data-dview={deskView}>
      <header className="topbar">
        <div className="brand">
          <strong>AJAY FX</strong>
          <span>IST desk</span>
        </div>
        <div className="hero">
          <em>{formatPair(symbol)}</em>
          {instrument && instrument.category !== "forex" ? <span className="muted hero-name">{instrument.name}</span> : null}
          <b>{quote ? formatPrice(symbol, quote.price) : last ? formatPrice(symbol, last.close) : "—"}</b>
          <span className={change == null ? "muted" : change >= 0 ? "up" : "down"}>{formatPercent(change)}</span>
          {wsConfig?.enabled ? (
            <span className="ws-live" data-status={wsStatus} title={wsStatus === "connected" ? "Live prices via Twelve Data" : `Live stream ${wsStatus}`}>
              <i />
              {wsStatus === "connected" ? "Live" : wsStatus === "connecting" ? "Connecting" : "Offline"}
            </span>
          ) : null}
        </div>
        <span className="clock">{clock}</span>
        <button type="button" className="ghost signout" onClick={() => void logout()}>
          Sign out
        </button>
      </header>
      <div className="workspace">
      <main ref={stageRef} className={pseudoFs ? "stage pseudo-fs" : "stage"}>
        <DesktopNav view={deskView} onView={setDeskView} />
        {deskView !== "chart" ? (
          <div className="d-view" data-view={deskView}>
            <div className="d-view-head">
              <h2>
                {deskView === "watch" ? "Watchlist" : deskView === "alerts" ? "Alerts" : deskView === "indicators" ? "Indicators" : "Profile"}
              </h2>
              <button type="button" className="d-view-close" aria-label="Close" onClick={() => setDeskView("chart")}>
                ×
              </button>
            </div>
            <div className="d-view-body">
            {deskView === "watch" ? (
              <Watchlist
                lists={lists}
                listId={activeListId}
                ready={listsReady}
                quotes={liveQuotes}
                active={symbol}
                onSelect={selectSymbol}
                onSwitch={rememberList}
                onCreate={(name) => enqueueListWrite(() => writeList("/api/watchlists", "POST", { name }))}
                onRename={(id, name) => enqueueListWrite(() => writeList(`/api/watchlists/${id}`, "PATCH", { name }))}
                onDuplicate={(id) => enqueueListWrite(() => writeList("/api/watchlists", "POST", { copyFrom: id }))}
                onDelete={(id) => enqueueListWrite(() => writeList(`/api/watchlists/${id}`, "DELETE"))}
                onAdd={addSymbol}
                onRemove={removeSymbol}
              />
            ) : null}
            {deskView === "alerts" ? (
              <>
                <AlertPanel
                  symbol={symbol}
                  alerts={alerts}
                  events={events}
                  price={price}
                  direction={direction}
                  repeatMode={repeatMode}
                  placeArmed={placeArmed}
                  webhookUrl={webhookUrl}
                  onPrice={setPrice}
                  onDirection={setDirection}
                  onRepeat={setRepeatMode}
                  onArm={() => setPlaceArmed((value) => !value)}
                  onCreate={() => void createAlert()}
                  onUpdate={(id, patch) => void updateAlert(id, patch)}
                  onDelete={(id) => void deleteAlert(id)}
                  onWebhook={(url) => void saveWebhook(url)}
                  onCheck={() => void checkNow()}
                  checking={checking}
                />
                <AlertList alerts={alerts} onDelete={(id) => void deleteAlert(id)} onCreate={() => { setTab("chart"); openMore(); }} />
              </>
            ) : null}
            {deskView === "indicators" ? (
              <div className="d-ind">
                <div className="d-ind-list">
                  {(["sma", "ema", "rsi"] as const).map((key) => (
                    <label key={key} className="d-ind-row">
                      <input type="checkbox" checked={indicators[key]} onChange={(event) => toggleIndicator(key, event.target.checked)} />
                      <span>{key.toUpperCase()}</span>
                      <input
                        type="number"
                        min={2}
                        max={500}
                        aria-label={`${key.toUpperCase()} length`}
                        value={indicators[`${key}Length` as "smaLength" | "emaLength" | "rsiLength"]}
                        onChange={(event) =>
                          setIndicatorLength(key, clampLength(event.target.value, indicators[`${key}Length` as "smaLength" | "emaLength" | "rsiLength"]))
                        }
                      />
                    </label>
                  ))}
                  <div className="d-ind-row">
                    <label>
                      <input
                        type="checkbox"
                        checked={indicators.body.enabled}
                        onChange={(event) => setIndicators({ ...indicators, body: { ...indicators.body, enabled: event.target.checked } })}
                      />
                      <span>Body %</span>
                    </label>
                    <button type="button" className="ghost icon-mini" aria-label="Body % settings" onClick={() => setBodyOpen(true)}>
                      Set
                    </button>
                  </div>
                  <div className="d-ind-row">
                    <label>
                      <input
                        type="checkbox"
                        checked={indicators.zones.enabled}
                        onChange={(event) => setIndicators({ ...indicators, zones: { ...indicators.zones, enabled: event.target.checked } })}
                      />
                      <span>Jeremy S/D</span>
                    </label>
                    <button type="button" className="ghost icon-mini" aria-label="Jeremy S/D settings" onClick={() => setZonesOpen(true)}>
                      Set
                    </button>
                  </div>
                  <div className="d-ind-row">
                    <label>
                      <input
                        type="checkbox"
                        checked={indicators.hurst.enabled}
                        onChange={(event) => setIndicators({ ...indicators, hurst: { ...indicators.hurst, enabled: event.target.checked } })}
                      />
                      <span>Hurst</span>
                    </label>
                    <button type="button" className="ghost icon-mini" aria-label="Hurst settings" onClick={() => setHurstOpen(true)}>
                      Set
                    </button>
                  </div>
                </div>
                <CustomIndicatorList {...customListProps} />
              </div>
            ) : null}
            {deskView === "profile" ? (
              <ProfilePanel webhookUrl={webhookUrl} onWebhook={(url) => void saveWebhook(url)} onSignOut={() => void logout()} />
            ) : null}
            </div>
          </div>
        ) : null}
        <div className="toolbar">
          <select className="pair-jump" aria-label="Symbol" value={symbol} onChange={(event) => setSymbol(event.target.value)}>
            <SymbolOptions symbols={SYMBOLS} />
          </select>
          <div className="tf-scroll">
            <TimeframeBar favourites={favourites} active={interval} onSelect={setInterval} onChange={setFavourites} />
          </div>
          <div className="ind-row">
          <label className="check">
            <input type="checkbox" checked={indicators.sma} onChange={(event) => setIndicators({ ...indicators, sma: event.target.checked })} />
            SMA
            <input
              type="number"
              min={2}
              max={500}
              value={indicators.smaLength}
              onChange={(event) => setIndicators({ ...indicators, smaLength: clampLength(event.target.value, indicators.smaLength) })}
            />
          </label>
          <label className="check">
            <input type="checkbox" checked={indicators.ema} onChange={(event) => setIndicators({ ...indicators, ema: event.target.checked })} />
            EMA
            <input
              type="number"
              min={2}
              max={500}
              value={indicators.emaLength}
              onChange={(event) => setIndicators({ ...indicators, emaLength: clampLength(event.target.value, indicators.emaLength) })}
            />
          </label>
          <label className="check">
            <input type="checkbox" checked={indicators.rsi} onChange={(event) => setIndicators({ ...indicators, rsi: event.target.checked })} />
            RSI
            <input
              type="number"
              min={2}
              max={500}
              value={indicators.rsiLength}
              onChange={(event) => setIndicators({ ...indicators, rsiLength: clampLength(event.target.value, indicators.rsiLength) })}
            />
          </label>
          <span className="check">
            <label>
              <input
                type="checkbox"
                checked={indicators.body.enabled}
                onChange={(event) => setIndicators({ ...indicators, body: { ...indicators.body, enabled: event.target.checked } })}
              />
              Body %
            </label>
            <button type="button" className="ghost icon-mini" aria-label="Body % settings" onClick={() => setBodyOpen(true)}>
              Set
            </button>
          </span>
          <span className="check">
            <label>
              <input
                type="checkbox"
                checked={indicators.zones.enabled}
                onChange={(event) => setIndicators({ ...indicators, zones: { ...indicators.zones, enabled: event.target.checked } })}
              />
              S/D
            </label>
            <button type="button" className="ghost icon-mini" aria-label="Jeremy S/D settings" onClick={() => setZonesOpen(true)}>
              Set
            </button>
          </span>
          <span className="check">
            <label>
              <input
                type="checkbox"
                checked={indicators.hurst.enabled}
                onChange={(event) => setIndicators({ ...indicators, hurst: { ...indicators.hurst, enabled: event.target.checked } })}
              />
              Hurst
            </label>
            <button type="button" className="ghost icon-mini" aria-label="Hurst settings" onClick={() => setHurstOpen(true)}>
              Set
            </button>
          </span>
          <button type="button" className="ghost pine-toolbar-btn" onClick={() => setCustomPanelOpen(true)}>
            + Pine
          </button>
          </div>
        </div>
        <div className="readout">
          {shown ? (
            <>
              <span>{formatIst(shown.time)}</span>
              <span>O <strong>{formatPrice(symbol, shown.open)}</strong></span>
              <span>H <strong>{formatPrice(symbol, shown.high)}</strong></span>
              <span>L <strong>{formatPrice(symbol, shown.low)}</strong></span>
              <span>C <strong>{formatPrice(symbol, shown.close)}</strong></span>
              {showVolume && shown.volume != null ? <span>V <strong>{shown.volume}</strong></span> : null}
            </>
          ) : (
            <span>Loading {formatPair(symbol)} {interval}…</span>
          )}
          <span className="hint">
            {alignment} · times in IST
            {instrument && instrument.category !== "forex" ? ` · ${instrument.yahoo}` : ""}
            {page.provider ? ` · ${page.provider}` : ""}
            {page.source === "aggregated" ? ` · from ${page.baseInterval}` : ""}
            {loadingHistory ? " · loading history" : ""}
            {updatedAt ? ` · ${formatIstClock(new Date(updatedAt))}` : ""}
          </span>
        </div>
        {error ? <div className="banner">{error}</div> : null}
        <div className="chart-wrap">
          <button
            type="button"
            className="chart-fs"
            aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
            onClick={() => void toggleFullscreen()}
          >
            {fullscreen ? <CompressIcon /> : <ExpandIcon />}
          </button>
          <DrawingToolbar
            tool={drawings.tool}
            magnet={drawings.magnet}
            canUndo={drawings.canUndo}
            selected={drawings.selected}
            label={drawings.label}
            onTool={drawings.setTool}
            onMagnet={drawings.setMagnet}
            onUndo={() => void drawings.undo()}
            onDelete={() => { void drawings.removeSelected(); setToast("Drawing deleted · Tap Undo to restore"); }}
            onDone={() => drawings.setSelectedId(null)}
            onClear={() => void drawings.removeAll()}
            onColor={(color) => drawings.patchSelected({ color })}
            onWidth={(lineWidth) => drawings.patchSelected({ lineWidth })}
            onOpacity={(fillOpacity) => drawings.patchSelected({ fillOpacity })}
            onLabel={(text) => drawings.patchSelected({ text })}
            onCreateAlert={() => void drawings.createAlertAtSelected()}
            pickerOpen={pickerOpen}
            onOpenPicker={() => setPickerOpen(true)}
            onClosePicker={() => setPickerOpen(false)}
          />
          {ready ? (
            <PriceChart
              candles={painted}
              sma={lines.sma}
              ema={lines.ema}
              rsi={indicators.rsi ? lines.rsi : null}
              bodyHighlight={indicators.body}
              jeremyZones={indicators.zones}
              hurst={indicators.hurst}
              alerts={alerts.filter((alert) => alert.symbol === symbol)}
              symbol={symbol}
              resetKey={`${symbol}:${interval}:${resetN}`}
              gridVisible={deskGrid}
              placeArmed={placeArmed}
              drawings={drawings.drawings}
              tool={drawings.tool}
              magnet={drawings.magnet}
              selectedDrawingId={drawings.selectedId}
              drawingStyle={drawings.style}
              drawingLabel={drawings.label}
              onSelectDrawing={drawings.setSelectedId}
              onAddDrawing={drawings.addDrawing}
              onMoveDrawing={drawings.moveDrawing}
              onCrosshair={(bar) => {
                if (!bar) {
                  setCrosshair(null);
                  return;
                }
                setCrosshair(painted.find((candle) => candle.time === bar.time) ?? bar);
              }}
              onNeedHistory={loadOlder}
              onAlertPrice={(id, next) => void updateAlert(id, { price: Number(next.toFixed(8)) })}
              customIndicators={customIndicators}
              previewIndicator={previewIndicator}
              onCustomIndicatorErrors={setCustomErrors}
              interval={interval}
              liveTick={wsStatus === "connected" ? (liveTicks[symbol] ?? null) : null}
              onLiveCandle={(candle) => setLiveCandle({ key: `${symbol}:${interval}`, candle })}
              onPlacePrice={(next) => {
                setPrice(formatPrice(symbol, next));
                setPlaceArmed(false);
                if (placingFromSheet.current) {
                  placingFromSheet.current = false;
                  setSheet("more");
                }
              }}
            />
          ) : null}
          {ready && painted.length === 0 && !error ? <div className="overlay">Loading candles…</div> : null}
          <DesktopHud
            title={instrument && instrument.category !== "forex" ? instrument.name : formatPair(symbol)}
            badge={monogram(symbol)}
            interval={interval}
            market={(instrument?.category ?? "forex").toUpperCase()}
            wsEnabled={Boolean(wsConfig?.enabled)}
            wsStatus={wsStatus}
            live={live}
            price={quote ? formatPrice(symbol, quote.price) : last ? formatPrice(symbol, last.close) : "—"}
            change={changeText}
            tone={change == null ? "flat" : change >= 0 ? "up" : "down"}
            ohlc={ohlc}
            rows={hudRows}
          />
          <ChartOverlay
            symbol={symbol}
            interval={interval}
            title={instrument && instrument.category !== "forex" ? instrument.name : formatPair(symbol)}
            badge={monogram(symbol)}
            live={live}
            price={quote ? formatPrice(symbol, quote.price) : last ? formatPrice(symbol, last.close) : "—"}
            change={changeText}
            tone={change == null ? "flat" : change >= 0 ? "up" : "down"}
            loading={switching || loadingHistory}
            scrolledBack={scrolledBack}
            activeTool={drawings.tool}
            legend={legend}
            legendItems={[
              ...(showVolume ? [{ id: "vol", label: "Vol" }] : []),
              ...(indicators.sma ? [{ id: "sma", label: `SMA ${indicators.smaLength}`, onRemove: () => toggleIndicator("sma", false) }] : []),
              ...(indicators.ema ? [{ id: "ema", label: `EMA ${indicators.emaLength}`, onRemove: () => toggleIndicator("ema", false) }] : []),
              ...(indicators.rsi ? [{ id: "rsi", label: `RSI ${indicators.rsiLength}`, onRemove: () => toggleIndicator("rsi", false) }] : []),
              ...(indicators.body.enabled ? [{ id: "body", label: "Body %", onRemove: () => toggleIndicator("body", false) }] : []),
              ...(indicators.zones.enabled ? [{ id: "zones", label: "S/D", onRemove: () => toggleIndicator("zones", false) }] : []),
              ...(indicators.hurst.enabled ? [{ id: "hurst", label: "Hurst", onRemove: () => toggleIndicator("hurst", false) }] : []),
            ]}
            customLegend={customIndicators.filter((item) => item.enabled).map((item) => ({
              id: String(item.id),
              name: item.name,
              ...(customErrors[String(item.id)] ? { error: customErrors[String(item.id)] } : {}),
              onRemove: () => void patchCustom(item, { enabled: false }),
            }))}
            ohlc={ohlc}
            canUndo={drawings.canUndo}
            placing={placeArmed}
            onUndo={() => void drawings.undo()}
            onLatest={() => { setScrolledBack(false); setResetN((n) => n + 1); }}
            onCancelPlace={cancelPlace}
            onCancelTool={() => drawings.setTool("cursor")}
          />
        </div>
        <DesktopBottomBar
          symbolRequest={symbolReq}
          symbol={symbol}
          symbols={SYMBOLS}
          interval={interval}
          favourites={favourites}
          onSymbol={setSymbol}
          onInterval={setInterval}
          onFavourites={setFavourites}
          drawOpen={drawOpen}
          onDraw={toggleDraw}
          onIndicators={() => setDeskView("indicators")}
          onPine={() => setStudio({ editing: null })}
          onAlerts={() => setDeskView("alerts")}
          hasAlert={alerts.some((alert) => alert.symbol === symbol && alert.enabled)}
          magnet={drawings.magnet}
          onMagnet={() => drawings.setMagnet(!drawings.magnet)}
          grid={deskGrid}
          onGrid={() => setDeskGrid((value) => !value)}
          fullscreen={fullscreen}
          onFullscreen={() => void toggleFullscreen()}
          onLatest={() => setResetN((n) => n + 1)}
          placing={placeArmed}
          onPlaceAlert={() => setPlaceArmed((value) => !value)}
          onClearDrawings={() => void drawings.removeAll()}
          info={[alignment, page.provider, updatedAt ? formatIstClock(new Date(updatedAt)) : ""].filter(Boolean).join(" · ")}
          clock={clock}
          canUndo={drawings.canUndo}
          onUndo={() => void drawings.undo()}
        />
        <ChartBar
          symbol={symbol}
          interval={interval}
          symbolOrder={watchlistSymbols.length ? watchlistSymbols : [...SYMBOLS]}
          timeframeOrder={orderTimeframes(["1m", "3m", "5m", "15m", "30m", "45m", "1h", "2h", "3h", "4h", "1D", "1W", "1M", ...favourites, interval])}
          drawOpen={drawOpen}
          hasAlert={alerts.some((alert) => alert.symbol === symbol && alert.enabled)}
          onSymbol={() => setSheet("symbol")}
          onTimeframe={() => setSheet("timeframe")}
          onSymbolChange={setSymbol}
          onTimeframeChange={setInterval}
          onDraw={toggleDraw}
          onIndicators={() => setSheet("indicators")}
          onAlert={openMore}
          onMore={openMore}
        />
        {customPanelOpen ? <CustomIndicatorsPanel {...customListProps} onClose={() => setCustomPanelOpen(false)} /> : null}
        {studio ? (
          <PineStudioModal
            key={studio.editing?.id ?? "new"}
            editing={studio.editing}
            previewActive={previewIndicator != null}
            previewError={customErrors.preview}
            hidden={studioHidden}
            onPreview={(indicator) => {
              setPreviewIndicator(indicator);
              setStudioHidden(indicator != null);
            }}
            onSave={saveStudio}
            onClose={() => {
              setPreviewIndicator(null);
              setStudioHidden(false);
              setStudio(null);
            }}
          />
        ) : null}
        {previewIndicator && studioHidden ? (
          <div className="pine-preview-bar" role="status">
            <span>
              Preview: <b>{previewIndicator.name}</b>
              {customErrors.preview ? <em className="pine-list-error"> · {customErrors.preview}</em> : null}
            </span>
            <button type="button" className="ghost" onClick={() => setStudioHidden(false)}>Back to Studio</button>
            <button type="button" className="ghost" onClick={() => { setPreviewIndicator(null); setStudioHidden(false); }}>Stop Preview</button>
          </div>
        ) : null}
        {bodyOpen ? (
          <BodyHighlighterDialog
            ranges={indicators.body.ranges}
            onChange={(ranges) => setIndicators({ ...indicators, body: { ...indicators.body, ranges } })}
            onClose={() => setBodyOpen(false)}
          />
        ) : null}
        {zonesOpen ? (
          <JeremyZonesDialog
            prefs={indicators.zones}
            onChange={(zones) => setIndicators({ ...indicators, zones })}
            onClose={() => setZonesOpen(false)}
          />
        ) : null}
        {hurstOpen ? (
          <HurstDialog
            prefs={indicators.hurst}
            onChange={(hurst) => setIndicators({ ...indicators, hurst })}
            onClose={() => setHurstOpen(false)}
          />
        ) : null}
        {sheet === "symbol" ? (
          <SymbolSheet
            symbols={SYMBOLS}
            active={symbol}
            quotes={liveQuotes}
            recent={recentSymbols}
            onSelect={(next) => {
              setSymbol(next);
              setSheet(null);
            }}
            onClose={() => setSheet(null)}
          />
        ) : null}
        {sheet === "timeframe" ? (
          <TimeframeSheet
            favourites={favourites}
            active={interval}
            onSelect={(next) => {
              setInterval(next);
              setSheet(null);
            }}
            onChange={setFavourites}
            onClose={() => setSheet(null)}
          />
        ) : null}
        {sheet === "indicators" ? (
          <IndicatorsSheet
            indicators={indicators}
            onToggle={toggleIndicator}
            onLength={setIndicatorLength}
            onBody={() => {
              setSheet(null);
              setBodyOpen(true);
            }}
            onZones={() => {
              setSheet(null);
              setZonesOpen(true);
            }}
            onHurst={() => {
              setSheet(null);
              setHurstOpen(true);
            }}
            onClose={() => setSheet(null)}
            custom={customListProps}
          />
        ) : null}
        {sheet === "more" ? (
          <MoreSheet
            symbolLabel={formatPair(symbol)}
            price={price}
            direction={direction}
            repeatMode={repeatMode}
            magnet={drawings.magnet}
            fullscreen={fullscreen}
            error={error}
            hint={`${alignment} · times in IST${page.provider ? ` · ${page.provider}` : ""}${updatedAt ? ` · updated ${formatIstClock(new Date(updatedAt))}` : ""}`}
            onPrice={setPrice}
            onDirection={setDirection}
            onRepeat={setRepeatMode}
            onPlace={() => {
              placingFromSheet.current = true;
              setPlaceArmed(true);
              setSheet(null);
            }}
            onCreate={() => {
              void createAlert().then((ok) => {
                if (!ok) return;
                setSheet(null);
                setToast(`Alert set · ${formatPair(symbol)} ${price}`);
              });
            }}
            onMagnet={drawings.setMagnet}
            onFullscreen={() => {
              setSheet(null);
              void toggleFullscreen();
            }}
            onClear={() => {
              void drawings.removeAll();
              setSheet(null);
            }}
            onClose={() => setSheet(null)}
          />
        ) : null}
        {toast ? (
          <div className="m-toast" role="status">
            {toast}
          </div>
        ) : null}
      </main>
      <aside className="slot slot-watch">
        <DockChrome title="Watchlist" onClose={() => togglePanel("watch")} onResize={startResize} />
        <Watchlist
          lists={lists}
          listId={activeListId}
          ready={listsReady}
          quotes={liveQuotes}
          active={symbol}
          onSelect={selectSymbol}
          onSwitch={rememberList}
          onCreate={(name) => enqueueListWrite(() => writeList("/api/watchlists", "POST", { name }))}
          onRename={(id, name) => enqueueListWrite(() => writeList(`/api/watchlists/${id}`, "PATCH", { name }))}
          onDuplicate={(id) => enqueueListWrite(() => writeList("/api/watchlists", "POST", { copyFrom: id }))}
          onDelete={(id) => enqueueListWrite(() => writeList(`/api/watchlists/${id}`, "DELETE"))}
          onAdd={addSymbol}
          onRemove={removeSymbol}
        />
      </aside>
      <aside className="slot slot-alerts">
        <DockChrome title="Alerts" onClose={() => togglePanel("alerts")} onResize={startResize} />
        <AlertPanel
          symbol={symbol}
          alerts={alerts}
          events={events}
          price={price}
          direction={direction}
          repeatMode={repeatMode}
          placeArmed={placeArmed}
          webhookUrl={webhookUrl}
          onPrice={setPrice}
          onDirection={setDirection}
          onRepeat={setRepeatMode}
          onArm={() => setPlaceArmed((value) => !value)}
          onCreate={() => void createAlert()}
          onUpdate={(id, patch) => void updateAlert(id, patch)}
          onDelete={(id) => void deleteAlert(id)}
          onWebhook={(url) => void saveWebhook(url)}
          onCheck={() => void checkNow()}
          checking={checking}
        />
        <AlertList alerts={alerts} onDelete={(id) => void deleteAlert(id)} onCreate={() => { setTab("chart"); openMore(); }} />
      </aside>
      {tab === "explore" ? (
        <div className="screen">
          <ExplorePanel />
        </div>
      ) : null}
      {tab === "profile" ? (
        <div className="screen">
          <ProfilePanel webhookUrl={webhookUrl} onWebhook={(url) => void saveWebhook(url)} onSignOut={() => void logout()} />
        </div>
      ) : null}
      <nav className="rail" aria-label="Side panels">
        <button type="button" className={panel === "watch" ? "rail-btn on" : "rail-btn"} aria-pressed={panel === "watch"} aria-label="Watchlist" title="Watchlist" onClick={() => togglePanel("watch")}>
          <WatchlistIcon />
        </button>
        <button type="button" className={panel === "alerts" ? "rail-btn on" : "rail-btn"} aria-pressed={panel === "alerts"} aria-label="Alerts" title="Alerts" onClick={() => togglePanel("alerts")}>
          <AlertsIcon />
        </button>
      </nav>
      </div>
      <nav className="tabbar" role="tablist" aria-label="Sections">
        <button type="button" role="tab" className={tab === "watch" ? "tab on" : "tab"} aria-selected={tab === "watch"} onClick={() => setTab("watch")}>
          <BookmarkIcon />
          Watchlist
        </button>
        <button type="button" role="tab" className={tab === "chart" ? "tab on" : "tab"} aria-selected={tab === "chart"} onClick={() => setTab("chart")}>
          <ChartIcon />
          Chart
        </button>
        <button type="button" role="tab" className={tab === "alerts" ? "tab on" : "tab"} aria-selected={tab === "alerts"} onClick={() => setTab("alerts")}>
          <AlertsIcon />
          Alert
        </button>
        <button type="button" role="tab" className={tab === "explore" ? "tab on" : "tab"} aria-selected={tab === "explore"} onClick={() => setTab("explore")}>
          <ExploreIcon />
          Explore
        </button>
        <button type="button" role="tab" className={tab === "profile" ? "tab on" : "tab"} aria-selected={tab === "profile"} onClick={() => setTab("profile")}>
          <ProfileIcon />
          Profile
        </button>
      </nav>
    </div>
  );
}

function DockChrome({ title, onClose, onResize }: { title: string; onClose: () => void; onResize: (event: React.PointerEvent<HTMLDivElement>) => void }) {
  return (
    <>
      <div
        className="dock-resize"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize side panel"
        onPointerDown={onResize}
      />
      <div className="dock-head">
        <h2>{title}</h2>
        <button type="button" className="dock-close" aria-label={`Close ${title}`} onClick={onClose}>
          ×
        </button>
      </div>
    </>
  );
}

function WatchlistIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M3.5 4.5h11M3.5 9h11M3.5 13.5h11" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function AlertsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M9 2.75a4.25 4.25 0 0 0-4.25 4.25c0 2.9-1.15 3.9-1.15 3.9h10.8s-1.15-1-1.15-3.9A4.25 4.25 0 0 0 9 2.75z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M7.5 13.1a1.5 1.5 0 0 0 3 0" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M5.5 2v2.5M5.5 12v3M12.5 3.5V6M12.5 13v3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3.5 4.5h4V12h-4zM10.5 6h4v7h-4z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function BookmarkIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M4.5 2.75h9v12.5L9 12.25l-4.5 3z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ExploreIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r="6.75" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m11.75 6.25-1.6 3.9-3.9 1.6 1.6-3.9z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ProfileIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r="6.75" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="9" cy="7.25" r="2.25" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4.75 13.9c.9-1.7 2.4-2.6 4.25-2.6s3.35.9 4.25 2.6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function isIos(): boolean {
  const nav = navigator as Navigator & { platform?: string; maxTouchPoints?: number };
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (nav.platform === "MacIntel" && (nav.maxTouchPoints ?? 0) > 1);
}

function webkitFullscreenElement(): Element | null {
  return (document as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement ?? null;
}

function ExpandIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function CompressIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6 2v4H2M10 2v4h4M14 10h-4v4M2 10h4v4" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function clampLength(value: string, fallback: number): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 2 || n > 500) return fallback;
  return n;
}

