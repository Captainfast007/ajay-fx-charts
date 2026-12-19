"use client";

import { useEffect, useState, type ReactNode } from "react";
import { TimeframeBar } from "@/components/TimeframeBar";
import { monogram } from "@/components/mobile/shared";
import { formatPair, getInstrument } from "@/lib/pairs";
import type { Direction, IndicatorPrefs, RepeatMode } from "@/lib/types";
import { CustomIndicatorList } from "@/components/indicators/CustomIndicatorList";
import type { CustomIndicatorListProps } from "@/components/indicators/CustomIndicatorList";

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="m-sheet-back"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="m-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="m-grab" aria-hidden="true" />
        <header>
          <h2>{title}</h2>
          <button type="button" className="m-x" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="m-sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function SymbolSheet({
  symbols,
  active,
  onSelect,
  onClose,
}: {
  symbols: readonly string[];
  active: string;
  onSelect: (symbol: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const needle = query.replace(/[\s/]/g, "").toLowerCase();
  const results = symbols.filter((symbol) =>
    `${symbol}${getInstrument(symbol)?.name ?? ""}`.replace(/[\s/]/g, "").toLowerCase().includes(needle),
  );
  return (
    <Sheet title="Symbol" onClose={onClose}>
      <input className="m-input" type="search" aria-label="Search symbols" placeholder="Search symbol" value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="m-list m-symbols">
        {results.length === 0 ? <p className="watch-empty">No matching symbols.</p> : null}
        {results.map((symbol) => (
          <div key={symbol} className={symbol === active ? "wl-row on" : "wl-row"}>
            <button type="button" className="wl-main" onClick={() => onSelect(symbol)}>
              <span className="wl-badge" aria-hidden="true">
                {monogram(symbol)}
              </span>
              <span className="wl-name">
                <b>{formatPair(symbol)}</b>
                <small>{getInstrument(symbol)?.name}</small>
              </span>
            </button>
          </div>
        ))}
      </div>
    </Sheet>
  );
}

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
  return (
    <Sheet title="Timeframe" onClose={onClose}>
      <TimeframeBar favourites={favourites} active={active} onSelect={onSelect} onChange={onChange} />
      <p className="m-note">Type a custom timeframe such as 3m, 45m, 2h or 2D. Press and hold a custom one to remove it.</p>
    </Sheet>
  );
}

export type IndicatorKey = "sma" | "ema" | "rsi" | "body";

export function IndicatorsSheet({
  indicators,
  onToggle,
  onLength,
  onBody,
  onClose,
  custom,
}: {
  indicators: IndicatorPrefs;
  onToggle: (key: IndicatorKey, on: boolean) => void;
  onLength: (key: "sma" | "ema" | "rsi", length: number) => void;
  onBody: () => void;
  onClose: () => void;
  /** Custom indicators section (M4B). Omitted = built-ins only. */
  custom?: CustomIndicatorListProps;
}) {
  const rows = [
    { key: "sma" as const, label: "SMA", on: indicators.sma, length: indicators.smaLength },
    { key: "ema" as const, label: "EMA", on: indicators.ema, length: indicators.emaLength },
    { key: "rsi" as const, label: "RSI", on: indicators.rsi, length: indicators.rsiLength },
  ];
  return (
    <Sheet title="Indicators" onClose={onClose}>
      <div className="m-list">
        {rows.map((row) => (
          <div key={row.key} className="m-row">
            <Switch label={row.label} checked={row.on} onChange={(on) => onToggle(row.key, on)} />
            <LengthInput label={`${row.label} length`} value={row.length} onCommit={(length) => onLength(row.key, length)} />
          </div>
        ))}
        <div className="m-row">
          <Switch label="Body highlighter" checked={indicators.body.enabled} onChange={(on) => onToggle("body", on)} />
          <button type="button" className="m-chip" onClick={onBody}>
            Ranges
          </button>
        </div>
      </div>
      {custom ? <CustomIndicatorList {...custom} /> : null}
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
    <Sheet title="More" onClose={onClose}>
      <h3 className="m-head">Add price alert · {symbolLabel}</h3>
      <label className="m-field">
        Level
        <input className="m-input" value={price} inputMode="decimal" onChange={(event) => onPrice(event.target.value)} />
      </label>
      <div className="m-field">
        Cross
        <Segments
          label="Cross direction"
          value={direction}
          options={[["up", "Up"], ["down", "Down"], ["either", "Either"]]}
          onChange={(next) => onDirection(next as Direction)}
        />
      </div>
      <div className="m-field">
        Fire
        <Segments
          label="Repeat"
          value={repeatMode}
          options={[["once", "Once"], ["every", "Every time"]]}
          onChange={(next) => onRepeat(next as RepeatMode)}
        />
      </div>
      {error ? <p className="m-error">{error}</p> : null}
      <div className="m-actions">
        <button type="button" className="m-btn m-btn-ghost" onClick={onPlace}>
          Place on chart
        </button>
        <button type="button" className="m-btn m-btn-solid" onClick={onCreate}>
          Set alert
        </button>
      </div>

      <div className="m-list">
        <div className="m-row">
          <Switch label="Magnet (snap to OHLC)" checked={magnet} onChange={onMagnet} />
        </div>
        <button type="button" className="m-row" onClick={onFullscreen}>
          {fullscreen ? "Exit fullscreen" : "Fullscreen"}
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
          {confirmClear ? "Tap again to remove them all" : `Clear all drawings on ${symbolLabel}`}
        </button>
      </div>
      <p className="m-note">{hint}</p>
    </Sheet>
  );
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="m-switch-row">
      <span>{label}</span>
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
