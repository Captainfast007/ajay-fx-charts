"use client";

// Desktop popovers opened from the bottom bar (symbol search, timeframe, more).

import { useEffect, useRef, useState, type ReactNode } from "react";
import { monogram } from "@/components/mobile/shared";
import { formatInterval, parseInterval } from "@/lib/intervals";
import { formatPair, getInstrument } from "@/lib/pairs";

function Pop({ kind, onClose, children }: { kind: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (ref.current?.contains(target as Node)) return;
      // The trigger button toggles the popover itself.
      if (target?.closest?.("[data-pop-trigger]")) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  return (
    <div ref={ref} className="d-pop" data-pop={kind} role="dialog" aria-label={kind}>
      {children}
    </div>
  );
}

export function SymbolPopover({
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
    <Pop kind="symbol" onClose={onClose}>
      <input className="d-pop-input" type="search" autoFocus aria-label="Search symbols" placeholder="Search symbol" value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="d-pop-list">
        {results.length === 0 ? <p className="d-pop-empty">No matching symbols.</p> : null}
        {results.map((symbol) => (
          <button key={symbol} type="button" className={symbol === active ? "d-pop-row on" : "d-pop-row"} onClick={() => onSelect(symbol)}>
            <span className="d-pop-badge" aria-hidden="true">
              {monogram(symbol)}
            </span>
            <span className="d-pop-name">
              <b>{formatPair(symbol)}</b>
              <small>{getInstrument(symbol)?.name}</small>
            </span>
          </button>
        ))}
      </div>
    </Pop>
  );
}

export function TimeframePopover({
  favourites,
  active,
  onSelect,
  onFavourites,
  onClose,
}: {
  favourites: string[];
  active: string;
  onSelect: (interval: string) => void;
  onFavourites: (favourites: string[]) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const shown = favourites.includes(active) ? favourites : [...favourites, active];

  function add() {
    const interval = parseInterval(draft);
    if (!interval) {
      setError("Use 3m, 45m, 2h, 2D, 1W");
      return;
    }
    const label = formatInterval(interval);
    if (!favourites.includes(label)) onFavourites([...favourites, label]);
    onSelect(label);
  }

  return (
    <Pop kind="timeframe" onClose={onClose}>
      <div className="d-pop-chips">
        {shown.map((item) => (
          <button key={item} type="button" className={item === active ? "d-pop-chip on" : "d-pop-chip"} onClick={() => onSelect(item)}>
            {item}
          </button>
        ))}
      </div>
      <form
        className="d-pop-custom"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <input
          className="d-pop-input"
          aria-label="Custom timeframe"
          placeholder="Custom: 45m, 2h, 2D"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setError("");
          }}
        />
        <button type="submit" className="d-pop-add">
          Add
        </button>
      </form>
      {error ? <p className="d-pop-error">{error}</p> : null}
    </Pop>
  );
}

export function MorePopover({
  info,
  clock,
  placing,
  onClearDrawings,
  onPlaceAlert,
  onClose,
}: {
  info: string;
  clock: string;
  placing: boolean;
  onClearDrawings: () => void;
  onPlaceAlert: () => void;
  onClose: () => void;
}) {
  return (
    <Pop kind="more" onClose={onClose}>
      <button type="button" className="d-pop-item" onClick={onClearDrawings}>
        Clear drawings on this pair
      </button>
      <button type="button" className="d-pop-item" onClick={onPlaceAlert}>
        {placing ? "Cancel alert placement" : "Place alert on chart"}
      </button>
      <div className="d-pop-info">
        <span>{info}</span>
        <span>{clock}</span>
      </div>
    </Pop>
  );
}
