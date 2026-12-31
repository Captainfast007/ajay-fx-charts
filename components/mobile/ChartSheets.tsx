"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { badgeStyle, instrumentDescription, monogram, SearchGlyph } from "@/components/mobile/shared";
import { changePercent, formatPercent } from "@/lib/format";
import { formatInterval, parseInterval } from "@/lib/intervals";
import { CATEGORIES, formatPair, formatPrice, getInstrument } from "@/lib/pairs";
import type { Direction, IndicatorPrefs, Quote, RepeatMode } from "@/lib/types";
import { CustomIndicatorList } from "@/components/indicators/CustomIndicatorList";
import type { CustomIndicatorListProps } from "@/components/indicators/CustomIndicatorList";

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const [dragY, setDragY] = useState(0);
  const swipe = useRef<{ y: number; t: number } | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  function startSwipe(event: ReactPointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("button")) return;
    swipe.current = { y: event.clientY, t: Date.now() };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveSwipe(event: ReactPointerEvent<HTMLDivElement>) {
    if (!swipe.current) return;
    setDragY(Math.max(0, event.clientY - swipe.current.y));
  }

  function endSwipe(event: ReactPointerEvent<HTMLDivElement>) {
    if (!swipe.current) return;
    const dy = Math.max(0, event.clientY - swipe.current.y);
    const dt = Math.max(1, Date.now() - swipe.current.t);
    swipe.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragY(0);
    if (dy > 72 || (dy > 28 && dy / dt > 0.45)) onClose();
  }

  return (
    <div
      className="m-sheet-back"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="m-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={dragY > 0 ? { transform: `translateY(${dragY}px)`, transition: "none" } : undefined}
      >
        <div
          className="m-sheet-drag"
          onPointerDown={startSwipe}
          onPointerMove={moveSwipe}
          onPointerUp={endSwipe}
          onPointerCancel={endSwipe}
        >
          <div className="m-grab" aria-hidden="true" />
          <header>
            <h2>{title}</h2>
            <button type="button" className="m-x" aria-label="Close" onClick={onClose}>
              ×
            </button>
          </header>
        </div>
        <div className="m-sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function SymbolSheet({
  symbols,
  active,
  quotes = [],
  recent = [],
  onSelect,
  onClose,
}: {
  symbols: readonly string[];
  active: string;
  quotes?: Quote[];
  recent?: string[];
  onSelect: (symbol: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<string>("all");
  const bySymbol = new Map(quotes.map((q) => [q.symbol, q]));
  const needle = query.replace(/[\s/]/g, "").toLowerCase();
  const results = symbols.filter((symbol) => {
    if (cat !== "all" && getInstrument(symbol)?.category !== cat) return false;
    if (!needle) return true;
    return `${symbol}${instrumentDescription(symbol)}`.replace(/[\s/]/g, "").toLowerCase().includes(needle);
  });
  const recentList = recent.filter((s) => symbols.includes(s)).slice(0, 5);

  return (
    <Sheet title="Symbol search" onClose={onClose}>
      <div className="m-search-wrap">
        <SearchGlyph size={16} />
        <input
          className="m-search-input"
          type="search"
          aria-label="Search symbols"
          placeholder="Search symbol or pair"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {query ? (
          <button type="button" className="m-search-clear" aria-label="Clear search" onClick={() => setQuery("")}>
            ×
          </button>
        ) : null}
      </div>

      <div className="m-cat-pills" role="tablist" aria-label="Symbol categories">
        <button type="button" role="tab" aria-selected={cat === "all"} className={cat === "all" ? "m-cat-pill on" : "m-cat-pill"} onClick={() => setCat("all")}>
          All
        </button>
        {CATEGORIES.map((c) => (
          <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} className={cat === c.id ? "m-cat-pill on" : "m-cat-pill"} onClick={() => setCat(c.id)}>
            {c.label}
          </button>
        ))}
      </div>

      {!needle && cat === "all" && recentList.length > 0 ? (
        <div className="m-recent-sec">
          <div className="m-sec-label">Recent</div>
          <div className="m-recent-row">
            {recentList.map((symbol) => (
              <button
                key={symbol}
                type="button"
                className={symbol === active ? "m-recent-chip on" : "m-recent-chip"}
                onClick={() => onSelect(symbol)}
              >
                {symbol}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="m-list m-symbols">
        {results.length === 0 ? <p className="watch-empty">No matching symbols.</p> : null}
        {results.map((symbol) => {
          const quote = bySymbol.get(symbol);
          const pct = quote ? changePercent(quote.price, quote.previousClose) : null;
          return (
            <div key={symbol} className={symbol === active ? "wl-row on" : "wl-row"}>
              <button type="button" className="wl-main" onClick={() => onSelect(symbol)}>
                <span className="wl-badge" style={badgeStyle(symbol)} aria-hidden="true">
                  {monogram(symbol)}
                </span>
                <span className="wl-name">
                  <b>{formatPair(symbol)}</b>
                  <small>{instrumentDescription(symbol)}</small>
                </span>
                {quote ? (
                  <span className="wl-num">
                    <b>{formatPrice(symbol, quote.price)}</b>
                    <small className={pct == null ? "" : pct >= 0 ? "up" : "down"}>{formatPercent(pct)}</small>
                  </span>
                ) : null}
              </button>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}

const TV_INTERVAL_GROUPS = [
  { label: "Minutes", items: ["1m", "3m", "5m", "15m", "30m", "45m"] },
  { label: "Hours", items: ["1h", "2h", "3h", "4h"] },
  { label: "Days", items: ["1D", "1W", "1M"] },
] as const;

const KNOWN_INTERVALS = new Set<string>(TV_INTERVAL_GROUPS.flatMap((g) => [...g.items]));

export function TimeframeSheet({
  favourites,
  active,
  onSelect,
  onChange,
  onClose,
}: {
  favourites: string[];
  active: string;
  onSelect: (interval: string) => void;
  onChange: (favourites: string[]) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const needle = draft.trim().toLowerCase();
  const customItems = favourites.filter((item) => !KNOWN_INTERVALS.has(item));

  function submitCustom() {
    const parsed = parseInterval(draft);
    if (!parsed) {
      setError("Use e.g. 3m, 45m, 2h, 2D, 1W");
      return;
    }
    const label = formatInterval(parsed);
    if (!favourites.includes(label)) onChange([...favourites, label]);
    onSelect(label);
    setDraft("");
    setError("");
  }

  return (
    <Sheet title="Chart interval" onClose={onClose}>
      <form
        className="m-search-wrap"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.trim()) submitCustom();
        }}
      >
        <SearchGlyph size={16} />
        <input
          className="m-search-input"
          aria-label="Search or add interval"
          placeholder="Search or add: 5m, 2h, 1D"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            if (error) setError("");
          }}
        />
        {draft.trim() ? (
          <button type="submit" className="m-tf-add">
            Add
          </button>
        ) : null}
      </form>
      {error ? <p className="m-error">{error}</p> : null}

      <div className="m-tf-sections">
        {TV_INTERVAL_GROUPS.map((group) => {
          const items = needle ? group.items.filter((item) => item.toLowerCase().includes(needle)) : group.items;
          if (items.length === 0) return null;
          return (
            <div key={group.label} className="m-tf-group">
              <div className="m-sec-label">{group.label}</div>
              <div className="m-tf-grid">
                {items.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={item === active ? "m-tf-cell on" : "m-tf-cell"}
                    aria-pressed={item === active}
                    onClick={() => onSelect(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
        {customItems.length > 0 ? (
          <div className="m-tf-group">
            <div className="m-sec-label">Custom</div>
            <div className="m-tf-grid">
              {customItems.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={item === active ? "m-tf-cell on" : "m-tf-cell"}
                  aria-pressed={item === active}
                  onClick={() => onSelect(item)}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    onChange(favourites.filter((f) => f !== item));
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

export type IndicatorKey = "sma" | "ema" | "rsi" | "body" | "zones" | "hurst";

export function IndicatorsSheet({
  indicators,
  onToggle,
  onLength,
  onBody,
  onZones,
  onHurst,
  onClose,
  custom,
}: {
  indicators: IndicatorPrefs;
  onToggle: (key: IndicatorKey, on: boolean) => void;
  onLength: (key: "sma" | "ema" | "rsi", length: number) => void;
  onBody: () => void;
  onZones: () => void;
  onHurst: () => void;
  onClose: () => void;
  /** Custom indicators section (M4B). Omitted = built-ins only. */
  custom?: CustomIndicatorListProps;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const rows = [
    { key: "sma" as const, label: "Moving Average Simple", short: "SMA", on: indicators.sma, length: indicators.smaLength },
    { key: "ema" as const, label: "Moving Average Exponential", short: "EMA", on: indicators.ema, length: indicators.emaLength },
    { key: "rsi" as const, label: "Relative Strength Index", short: "RSI", on: indicators.rsi, length: indicators.rsiLength },
  ].filter((row) => !needle || row.label.toLowerCase().includes(needle) || row.short.toLowerCase().includes(needle));
  const showBody = !needle || "body highlighter candle %".includes(needle);
  const showZones = !needle || "jeremy seydler supply demand zones s/d".includes(needle);
  const showHurst = !needle || "hurst trend filter exponent".includes(needle);

  return (
    <Sheet title="Indicators" onClose={onClose}>
      <div className="m-search-wrap">
        <SearchGlyph size={16} />
        <input
          className="m-search-input"
          type="search"
          aria-label="Search indicators"
          placeholder="Search indicators"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {query ? (
          <button type="button" className="m-search-clear" aria-label="Clear indicator search" onClick={() => setQuery("")}>
            ×
          </button>
        ) : null}
      </div>

      {rows.length > 0 || showBody || showZones || showHurst ? (
        <>
          <div className="m-sec-label">Built-in</div>
          <div className="m-list">
            {rows.map((row) => (
              <div key={row.key} className="m-row">
                <div className="m-ind-meta">
                  <IndicatorLineGlyph />
                  <Switch label={row.short} sub={row.label} checked={row.on} onChange={(on) => onToggle(row.key, on)} />
                </div>
                <LengthInput label={`${row.short} length`} value={row.length} onCommit={(length) => onLength(row.key, length)} />
              </div>
            ))}
            {showBody ? (
              <div className="m-row">
                <div className="m-ind-meta">
                  <CandleGlyph />
                  <Switch label="Body highlighter" sub="Candle body % & ATR" checked={indicators.body.enabled} onChange={(on) => onToggle("body", on)} />
                </div>
                <button type="button" className="m-chip" onClick={onBody}>
                  Ranges
                </button>
              </div>
            ) : null}
            {showZones ? (
              <div className="m-row">
                <div className="m-ind-meta">
                  <CandleGlyph />
                  <Switch
                    label="Jeremy S/D"
                    sub="Supply & demand zones"
                    checked={indicators.zones.enabled}
                    onChange={(on) => onToggle("zones", on)}
                  />
                </div>
                <button type="button" className="m-chip" onClick={onZones}>
                  Rules
                </button>
              </div>
            ) : null}
            {showHurst ? (
              <div className="m-row">
                <div className="m-ind-meta">
                  <IndicatorLineGlyph />
                  <Switch
                    label="Hurst"
                    sub="Trend filter"
                    checked={indicators.hurst.enabled}
                    onChange={(on) => onToggle("hurst", on)}
                  />
                </div>
                <button type="button" className="m-chip" onClick={onHurst}>
                  Set
                </button>
              </div>
            ) : null}
          </div>
        </>
      ) : null}

      {custom ? (
        <div className="m-custom-sec">
          <div className="m-sec-label">Personal · Pine scripts</div>
          <CustomIndicatorList {...custom} />
        </div>
      ) : null}
    </Sheet>
  );
}

export function MoreSheet({
  symbolLabel,
  price,
  direction,
  repeatMode,
  magnet,
  fullscreen,
  error,
  hint,
  onPrice,
  onDirection,
  onRepeat,
  onPlace,
  onCreate,
  onMagnet,
  onFullscreen,
  onClear,
  onClose,
}: {
  symbolLabel: string;
  price: string;
  direction: Direction;
  repeatMode: RepeatMode;
  magnet: boolean;
  fullscreen: boolean;
  error: string;
  hint: string;
  onPrice: (price: string) => void;
  onDirection: (direction: Direction) => void;
  onRepeat: (repeatMode: RepeatMode) => void;
  onPlace: () => void;
  onCreate: () => void;
  onMagnet: (on: boolean) => void;
  onFullscreen: () => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const [confirmClear, setConfirmClear] = useState(false);
  return (
    <Sheet title={`${symbolLabel} · Options`} onClose={onClose}>
      <div className="m-sec-label">Add price alert</div>
      <label className="m-field">
        Level
        <input className="m-input" value={price} inputMode="decimal" onChange={(event) => onPrice(event.target.value)} />
      </label>
      <div className="m-field">
        Condition
        <Segments
          label="Cross direction"
          value={direction}
          options={[["up", "Crossing Up"], ["down", "Crossing Down"], ["either", "Either"]]}
          onChange={(next) => onDirection(next as Direction)}
        />
      </div>
      <div className="m-field">
        Trigger
        <Segments
          label="Repeat"
          value={repeatMode}
          options={[["once", "Only once"], ["every", "Every time"]]}
          onChange={(next) => onRepeat(next as RepeatMode)}
        />
      </div>
      {error ? <p className="m-error">{error}</p> : null}
      <div className="m-actions">
        <button type="button" className="m-btn m-btn-ghost" onClick={onPlace}>
          Place on chart
        </button>
        <button type="button" className="m-btn m-btn-solid" onClick={onCreate}>
          Create alert
        </button>
      </div>

      <div className="m-sec-label">Chart tools</div>
      <div className="m-list">
        <div className="m-row">
          <Switch label="Magnet mode" sub="Snap drawings to OHLC" checked={magnet} onChange={onMagnet} />
        </div>
        <button type="button" className="m-row" onClick={onFullscreen}>
          <span>{fullscreen ? "Exit fullscreen" : "Fullscreen chart"}</span>
          <span className="m-chev">›</span>
        </button>
        <button
          type="button"
          className="m-row danger"
          onClick={() => {
            if (!confirmClear) {
              setConfirmClear(true);
              return;
            }
            setConfirmClear(false);
            onClear();
          }}
        >
          {confirmClear ? "Tap again to remove all drawings" : `Remove all drawings on ${symbolLabel}`}
        </button>
      </div>
      <p className="m-note">{hint}</p>
    </Sheet>
  );
}

function Switch({ label, sub, checked, onChange }: { label: string; sub?: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="m-switch-row">
      <span className="m-switch-text">
        <b>{label}</b>
        {sub ? <small>{sub}</small> : null}
      </span>
      <span className="m-switch">
        <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} />
        <span />
      </span>
    </label>
  );
}

function Segments({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
}) {
  return (
    <div className="m-seg" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function LengthInput({ label, value, onCommit }: { label: string; value: number; onCommit: (length: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  return (
    <input
      className="m-len"
      aria-label={label}
      inputMode="numeric"
      value={draft}
      onChange={(event) => {
        setDraft(event.target.value);
        const next = Number(event.target.value);
        if (Number.isInteger(next) && next >= 2 && next <= 500) onCommit(next);
      }}
      onBlur={() => setDraft(String(value))}
    />
  );
}

function IndicatorLineGlyph() {
  return (
    <svg className="m-ind-ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 16 8.5 10.5 12.5 14 20 6.5" />
    </svg>
  );
}

function CandleGlyph() {
  return (
    <svg className="m-ind-ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 4v3m0 10v3M16 3v5m0 8v5" />
      <rect x="6" y="7" width="4" height="10" rx="1" />
      <rect x="14" y="8" width="4" height="8" rx="1" />
    </svg>
  );
}
