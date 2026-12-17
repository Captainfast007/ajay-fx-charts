"use client";

import { useEffect, useId, useRef, useState } from "react";
import { SymbolOptions } from "@/components/SymbolOptions";
import { CATEGORIES, SYMBOLS, formatPair, formatPrice, getInstrument } from "@/lib/pairs";
import { changePercent, formatPercent } from "@/lib/format";
import type { Quote } from "@/lib/types";
import type { Watchlist as WatchlistRecord } from "@/lib/watchlists";

type Props = {
  lists: WatchlistRecord[];
  listId: number | null;
  ready: boolean;
  quotes: Quote[];
  active: string;
  onSelect: (symbol: string) => void;
  onSwitch: (id: number) => void;
  onCreate: (name: string) => void;
  onRename: (id: number, name: string) => void;
  onDuplicate: (id: number) => void;
  onDelete: (id: number) => void;
  onAdd: (symbol: string) => void;
  onRemove: (symbol: string) => void;
};

type MenuMode = "menu" | "create" | "rename" | "delete";

export function Watchlist({
  lists,
  listId,
  ready,
  quotes,
  active,
  onSelect,
  onSwitch,
  onCreate,
  onRename,
  onDuplicate,
  onDelete,
  onAdd,
  onRemove,
}: Props) {
  const list = lists.find((item) => item.id === listId) ?? lists[0] ?? null;
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<MenuMode>("menu");
  const [draft, setDraft] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const bySymbol = new Map(quotes.map((quote) => [quote.symbol, quote]));
  const used = new Set(list?.symbols ?? []);
  const available = SYMBOLS.filter((symbol) => !used.has(symbol));
  const groups = CATEGORIES.map((category) => ({
    ...category,
    symbols: (list?.symbols ?? []).filter((symbol) => getInstrument(symbol)?.category === category.id),
  })).filter((group) => group.symbols.length);
  const canDelete = lists.length > 1;

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggleMenu() {
    setOpen((value) => {
      if (!value) {
        setMode("menu");
        setDraft("");
      }
      return !value;
    });
  }

  return (
    <section className="watch">
      <div className="watch-menu" ref={menuRef}>
        <button
          type="button"
          className="watch-menu-btn"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={menuId}
          onClick={toggleMenu}
        >
          <span>{list?.name ?? "Watchlist"}</span>
          <Caret />
        </button>
        {open && list ? (
          <div className="watch-drop" id={menuId} role={mode === "menu" ? "menu" : "dialog"} aria-label={mode === "delete" ? "Delete watchlist" : "Watchlists"}>
            {mode === "menu" ? (
              <>
                {lists.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    aria-current={item.id === list.id ? "true" : undefined}
                    className={item.id === list.id ? "item on" : "item"}
                    onClick={() => {
                      onSwitch(item.id);
                      setOpen(false);
                    }}
                  >
                    {item.name}
                  </button>
                ))}
                <div className="watch-drop-rule" />
                <button
                  type="button"
                  role="menuitem"
                  className="item"
                  onClick={() => {
                    setMode("create");
                    setDraft("");
                  }}
                >
                  Create new list
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="item"
                  onClick={() => {
                    setMode("rename");
                    setDraft(list.name);
                  }}
                >
                  Rename
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="item"
                  onClick={() => {
                    onDuplicate(list.id);
                    setOpen(false);
                  }}
                >
                  Duplicate
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="item danger"
                  disabled={!canDelete}
                  title={canDelete ? undefined : "Keep at least one list"}
                  onClick={() => setMode("delete")}
                >
                  Delete
                </button>
              </>
            ) : null}
            {mode === "create" || mode === "rename" ? (
              <form
                className="watch-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const name = draft.trim().replace(/\s+/g, " ");
                  if (!name) return;
                  if (mode === "create") onCreate(name);
                  else onRename(list.id, name);
                  setOpen(false);
                }}
              >
                <input
                  aria-label={mode === "create" ? "New list name" : "List name"}
                  value={draft}
                  maxLength={40}
                  autoFocus
                  placeholder={mode === "create" ? "List name" : "Rename"}
                  onChange={(event) => setDraft(event.target.value)}
                />
                <button type="submit" className="solid">
                  {mode === "create" ? "Create" : "Save"}
                </button>
                <button type="button" className="ghost" onClick={() => setMode("menu")}>
                  Cancel
                </button>
              </form>
            ) : null}
            {mode === "delete" ? (
              <div className="watch-confirm">
                <p>
                  Delete <b>{list.name}</b>? Alerts stay. This only removes the list.
                </p>
                <div className="watch-form">
                  <button
                    type="button"
                    className="danger-btn"
                    onClick={() => {
                      onDelete(list.id);
                      setOpen(false);
                    }}
                  >
                    Delete
                  </button>
                  <button type="button" className="ghost" onClick={() => setMode("menu")}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="watch-cols" aria-hidden="true">
        <span>Symbol</span>
        <span>Last</span>
        <span>Chg</span>
      </div>
      <div className="watch-list">
        {!ready ? <p className="watch-empty">Loading watchlists…</p> : null}
        {ready && list && list.symbols.length === 0 ? <p className="watch-empty">This list is empty.</p> : null}
        {groups.map((group) => (
          <div key={group.id}>
            <div className="watch-cat">{group.label}</div>
            {group.symbols.map((symbol) => {
              const quote = bySymbol.get(symbol);
              const change = quote ? changePercent(quote.price, quote.previousClose) : null;
              return (
                <div key={symbol} className={symbol === active ? "pair on" : "pair"}>
                  <button type="button" className="pair-main" onClick={() => onSelect(symbol)}>
                    <span>{formatPair(symbol)}</span>
                    <small>{quote ? formatPrice(symbol, quote.price) : "—"}</small>
                    <b className={change == null ? "" : change >= 0 ? "up" : "down"}>{formatPercent(change)}</b>
                  </button>
                  <button type="button" className="pair-remove" aria-label={`Remove ${formatPair(symbol)}`} onClick={() => onRemove(symbol)}>
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {list ? (
        <label className="watch-add">
          <select
            aria-label="Add symbol"
            value=""
            disabled={available.length === 0}
            onChange={(event) => {
              if (event.target.value) onAdd(event.target.value);
            }}
          >
            <option value="">{available.length === 0 ? "All symbols added" : "Add symbol"}</option>
            <SymbolOptions symbols={available} />
          </select>
        </label>
      ) : null}
    </section>
  );
}

function Caret() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
