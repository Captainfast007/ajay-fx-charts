"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CATEGORIES, SYMBOLS, formatPair, formatPrice, getInstrument } from "@/lib/pairs";
import { changePercent, formatPercent } from "@/lib/format";
import { badgeStyle, instrumentDescription } from "@/components/mobile/shared";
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
  const [editing, setEditing] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState<string>("all");
  const menuRef = useRef<HTMLDivElement>(null);
  const pillsRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const bySymbol = new Map(quotes.map((quote) => [quote.symbol, quote]));
  const used = new Set(list?.symbols ?? []);
  const allGroups = CATEGORIES.map((category) => ({
    ...category,
    symbols: (list?.symbols ?? []).filter((symbol) => getInstrument(symbol)?.category === category.id),
  })).filter((group) => group.symbols.length);
  const groups = catFilter === "all" ? allGroups : allGroups.filter((group) => group.id === catFilter);
  const canDelete = lists.length > 1;
  const needle = query.replace(/[\s/]/g, "").toLowerCase();
  const results = SYMBOLS.filter((symbol) =>
    `${symbol}${getInstrument(symbol)?.name ?? ""}`.replace(/[\s/]/g, "").toLowerCase().includes(needle),
  );

  useEffect(() => {
    const strip = pillsRef.current;
    const pill = strip?.querySelector<HTMLElement>("[aria-selected='true']");
    if (strip && pill) strip.scrollLeft = pill.offsetLeft - (strip.clientWidth - pill.clientWidth) / 2;
  }, [list?.id, lists.length]);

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

  function closeSearch() {
    setSearching(false);
    setQuery("");
  }

  return (
    <section className="wl">
      <div className="wl-top" ref={menuRef}>
        <button
          type="button"
          className="wl-icon"
          aria-label="Watchlist options"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={menuId}
          onClick={toggleMenu}
        >
          <MoreIcon />
        </button>
        {editing ? (
          <button type="button" className="wl-done" onClick={() => setEditing(false)}>
            Done
          </button>
        ) : null}
        <button type="button" className="wl-icon wl-search-btn" aria-label="Search symbols" onClick={() => { setOpen(false); setSearching(true); }}>
          <SearchIcon />
        </button>
        {open ? (
          <div className="watch-drop wl-drop" id={menuId} role={mode === "menu" ? "menu" : "dialog"} aria-label={mode === "delete" ? "Delete watchlist" : "Watchlist options"}>
            {mode === "menu" ? (
              <>
                <button type="button" role="menuitem" className="item" onClick={() => { setMode("create"); setDraft(""); }}>
                  Create new list
                </button>
                {list ? (
                  <>
                    <button type="button" role="menuitem" className="item" onClick={() => { setMode("rename"); setDraft(list.name); }}>
                      Rename
                    </button>
                    <button type="button" role="menuitem" className="item" onClick={() => { onDuplicate(list.id); setOpen(false); }}>
                      Duplicate
                    </button>
                    <button type="button" role="menuitem" className="item" disabled={!list.symbols.length} onClick={() => { setEditing(true); setOpen(false); }}>
                      Remove symbols
                    </button>
                    <div className="watch-drop-rule" />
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
                  else if (list) onRename(list.id, name);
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
            {mode === "delete" && list ? (
              <div className="watch-confirm">
                <p>
                  Delete <b>{list.name}</b>? Alerts stay. This only removes the list.
                </p>
                <div className="watch-form">
                  <button type="button" className="danger-btn" onClick={() => { onDelete(list.id); setOpen(false); }}>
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

      <div className="wl-pills" role="tablist" aria-label="Watchlists" ref={pillsRef}>
        {lists.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={item.id === list?.id}
            className={item.id === list?.id ? "wl-pill on" : "wl-pill"}
            onClick={() => {
              onSwitch(item.id);
              setEditing(false);
            }}
          >
            {item.name}
          </button>
        ))}
      </div>

      <div className="wl-list">
        {!ready ? <p className="watch-empty">Loading watchlists…</p> : null}
        {ready && list && list.symbols.length === 0 ? <p className="watch-empty">This list is empty. Tap search to add symbols.</p> : null}
        {groups.map((group) => (
          <div key={group.id}>
            <div className="wl-cat">{group.label}</div>
            {group.symbols.map((symbol) => {
              const quote = bySymbol.get(symbol);
              const change = quote ? changePercent(quote.price, quote.previousClose) : null;
              return (
                <div key={symbol} className={symbol === active ? "wl-row on" : "wl-row"}>
                  <button type="button" className="wl-main" onClick={() => onSelect(symbol)}>
                    <Badge symbol={symbol} />
                    <SymbolName symbol={symbol} />
                    <span className="wl-quote">
                      <b>{quote ? formatPrice(symbol, quote.price) : "—"}</b>
                      <small className={change == null ? "" : change >= 0 ? "up" : "down"}>{formatPercent(change)}</small>
                    </span>
                  </button>
                  {editing ? (
                    <button type="button" className="wl-side down" aria-label={`Remove ${formatPair(symbol)}`} onClick={() => onRemove(symbol)}>
                      ×
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {searching ? (
        <div className="wl-search" role="dialog" aria-label="Search symbols" onKeyDown={(event) => { if (event.key === "Escape") closeSearch(); }}>
          <div className="wl-search-bar">
            <input type="search" aria-label="Search symbols" placeholder="Search symbol" autoFocus value={query} onChange={(event) => setQuery(event.target.value)} />
            <button type="button" className="wl-done" onClick={closeSearch}>
              Cancel
            </button>
          </div>
          <div className="wl-list">
            {results.length === 0 ? <p className="watch-empty">No matching symbols.</p> : null}
            {results.map((symbol) => {
              const added = used.has(symbol);
              return (
                <div key={symbol} className="wl-row">
                  <button type="button" className="wl-main" onClick={() => { closeSearch(); onSelect(symbol); }}>
                    <Badge symbol={symbol} />
                    <SymbolName symbol={symbol} />
                  </button>
                  <button
                    type="button"
                    className={added ? "wl-side up" : "wl-side"}
                    disabled={!list}
                    aria-label={`${added ? "Remove" : "Add"} ${formatPair(symbol)}`}
                    onClick={() => (added ? onRemove(symbol) : onAdd(symbol))}
                  >
                    {added ? "✓" : "+"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function Badge({ symbol }: { symbol: string }) {
  const length = getInstrument(symbol)?.category === "forex" ? 2 : 1;
  return (
    <span className="wl-badge" style={badgeStyle(symbol)} aria-hidden="true">
      {symbol.slice(0, length)}
    </span>
  );
}

function SymbolName({ symbol }: { symbol: string }) {
  return (
    <span className="wl-name">
      <b>{formatPair(symbol)}</b>
      <small>{instrumentDescription(symbol)}</small>
    </span>
  );
}

function MoreIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <path d="M5 11h.01M11 11h.01M17 11h.01" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <circle cx="9.5" cy="9.5" r="6" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="m14 14 4.5 4.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
