"use client";

// Floating bottom controls (desktop only; hidden by CSS below 768px).

import { useEffect, useState } from "react";
import { IndicatorsIcon, LatestIcon, MoreIcon, PencilIcon, UndoIcon, monogram } from "@/components/mobile/shared";
import { MorePopover, SymbolPopover, TimeframePopover } from "@/components/desktop/DesktopPopovers";
import { formatPair } from "@/lib/pairs";

export type DesktopBottomBarProps = {
  /** Increment to open the symbol popover (the "/" shortcut). */
  symbolRequest?: number;
  symbol: string;
  symbols: readonly string[];
  interval: string;
  favourites: string[];
  onSymbol: (symbol: string) => void;
  onInterval: (interval: string) => void;
  onFavourites: (favourites: string[]) => void;
  drawOpen: boolean;
  onDraw: () => void;
  onIndicators: () => void;
  onPine: () => void;
  onAlerts: () => void;
  hasAlert: boolean;
  magnet: boolean;
  onMagnet: () => void;
  grid: boolean;
  onGrid: () => void;
  fullscreen: boolean;
  onFullscreen: () => void;
  onLatest: () => void;
  placing: boolean;
  onPlaceAlert: () => void;
  onClearDrawings: () => void;
  info: string;
  clock: string;
  canUndo: boolean;
  onUndo: () => void;
};

type Pop = "symbol" | "timeframe" | "more" | null;

export function DesktopBottomBar(p: DesktopBottomBarProps) {
  const [pop, setPop] = useState<Pop>(null);
  const toggle = (next: Exclude<Pop, null>) => setPop((current) => (current === next ? null : next));
  const close = () => setPop(null);
  const { symbolRequest } = p;
  useEffect(() => {
    if (symbolRequest) setPop("symbol");
  }, [symbolRequest]);

  return (
    <>
      <div className="d-bottom">
        <div className="d-bottom-left">
          <span className="d-bottom-badge" aria-hidden="true">
            {monogram(p.symbol)}
          </span>
          <button type="button" data-pop-trigger aria-label="Change symbol" title="Change symbol" aria-expanded={pop === "symbol"} onClick={() => toggle("symbol")}>
            {formatPair(p.symbol)}
          </button>
          <button type="button" data-pop-trigger aria-label="Change timeframe" title="Change timeframe" aria-expanded={pop === "timeframe"} onClick={() => toggle("timeframe")}>
            {p.interval}
          </button>
        </div>
        <div className="d-bottom-center" role="toolbar" aria-label="Chart actions">
          <button type="button" className={p.drawOpen ? "on" : ""} aria-label="Drawings" title="Drawings" aria-pressed={p.drawOpen} onClick={p.onDraw}>
            <PencilIcon />
          </button>
          <button type="button" aria-label="Indicators" title="Indicators" onClick={p.onIndicators}>
            <IndicatorsIcon />
          </button>
          <button type="button" aria-label="Pine Studio" title="Pine Studio" onClick={p.onPine}>
            <CodeIcon />
          </button>
          <button type="button" aria-label="Alerts" title="Alerts" onClick={p.onAlerts}>
            <BellIcon />
            {p.hasAlert ? <i className="d-dot" aria-hidden="true" /> : null}
          </button>
          <button type="button" className={p.magnet ? "on" : ""} aria-label="Magnet" title="Magnet" aria-pressed={p.magnet} onClick={p.onMagnet}>
            <MagnetIcon />
          </button>
          <button type="button" className={p.grid ? "on" : ""} aria-label="Grid lines" title="Grid lines" aria-pressed={p.grid} onClick={p.onGrid}>
            <GridIcon />
          </button>
          <button type="button" aria-label={p.fullscreen ? "Exit fullscreen" : "Fullscreen"} title={p.fullscreen ? "Exit fullscreen" : "Fullscreen"} onClick={p.onFullscreen}>
            {p.fullscreen ? <CompressIcon /> : <ExpandIcon />}
          </button>
          <button type="button" aria-label="Go to latest candle" title="Go to latest candle" onClick={p.onLatest}>
            <LatestIcon />
          </button>
          <button type="button" data-pop-trigger aria-label="More" title="More" aria-expanded={pop === "more"} onClick={() => toggle("more")}>
            <MoreIcon />
          </button>
        </div>
        <button type="button" className="d-bottom-right" aria-label="Undo drawing" title="Undo drawing" disabled={!p.canUndo} onClick={p.onUndo}>
          <UndoIcon />
        </button>
      </div>
      {pop === "symbol" ? (
        <SymbolPopover
          symbols={p.symbols}
          active={p.symbol}
          onSelect={(next) => {
            p.onSymbol(next);
            close();
          }}
          onClose={close}
        />
      ) : null}
      {pop === "timeframe" ? (
        <TimeframePopover
          favourites={p.favourites}
          active={p.interval}
          onSelect={(next) => {
            p.onInterval(next);
            close();
          }}
          onFavourites={p.onFavourites}
          onClose={close}
        />
      ) : null}
      {pop === "more" ? (
        <MorePopover
          info={p.info}
          clock={p.clock}
          placing={p.placing}
          onClearDrawings={() => {
            p.onClearDrawings();
            close();
          }}
          onPlaceAlert={() => {
            p.onPlaceAlert();
            close();
          }}
          onClose={close}
        />
      ) : null}
    </>
  );
}

function CodeIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 5l-3 14" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5a2 2 0 0 0 4 0" />
    </svg>
  );
}

function MagnetIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 4v8a7 7 0 0 0 14 0V4h-4v8a3 3 0 0 1-6 0V4zM5 8h4M15 8h4" />
    </svg>
  );
}

function GridIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <path d="M4 4h16v16H4zM4 12h16M12 4v16" />
    </svg>
  );
}

function ExpandIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function CompressIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6 2v4H2M10 2v4h4M14 10h-4v4M2 10h4v4" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
