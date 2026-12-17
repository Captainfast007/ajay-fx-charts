"use client";

import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { formatInterval, parseInterval } from "@/lib/intervals";
import { DEFAULT_FAVOURITES } from "@/lib/types";

type Props = {
  favourites: string[];
  active: string;
  onSelect: (interval: string) => void;
  onChange: (favourites: string[]) => void;
};

type Menu = { label: string; x: number; y: number };

const HOLD_MS = 500;

export function TimeframeBar({ favourites, active, onSelect, onChange }: Props) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [menu, setMenu] = useState<Menu | null>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const suppressClick = useRef(false);
  const hold = useRef<{ id: number; x: number; y: number } | null>(null);
  const shown = favourites.includes(active) ? favourites : [...favourites, active];
  const mobileItems = mobileTimeframes(favourites, active);

  useEffect(() => {
    const strip = stripRef.current;
    const selected = strip?.querySelector<HTMLElement>(".pair.on");
    if (!strip || !selected || strip.clientWidth === 0) return;
    const left = selected.offsetLeft - (strip.clientWidth - selected.offsetWidth) / 2;
    strip.scrollTo({ left: Math.max(0, left) });
  }, [active, mobileItems.join("|")]);

  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  useEffect(() => () => {
    if (hold.current) window.clearTimeout(hold.current.id);
  }, []);

  function add() {
    const interval = parseInterval(draft);
    if (!interval) {
      setError("Use 3m, 45m, 2h, 2D, 1W");
      return;
    }
    const label = formatInterval(interval);
    if (!favourites.includes(label)) onChange([...favourites, label]);
    onSelect(label);
    setDraft("");
    setError("");
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= favourites.length || from === to) return;
    const next = favourites.slice();
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  }

  function clearHold() {
    if (!hold.current) return;
    window.clearTimeout(hold.current.id);
    hold.current = null;
  }

  function swallowNextClick() {
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 700);
  }

  function openMenu(label: string, x: number, y: number) {
    if (!favourites.includes(label)) return;
    const width = 140;
    const left = Math.max(8, Math.min(x, window.innerWidth - width - 8));
    const top = Math.min(y + 6, window.innerHeight - 48);
    setMenu({ label, x: left, y: top });
  }

  function startHold(event: ReactPointerEvent, label: string) {
    if (event.button !== 0 || !favourites.includes(label)) return;
    clearHold();
    const x = event.clientX;
    const y = event.clientY;
    const id = window.setTimeout(() => {
      hold.current = null;
      swallowNextClick();
      openMenu(label, x, y);
    }, HOLD_MS);
    hold.current = { id, x, y };
  }

  function moveHold(event: ReactPointerEvent) {
    const current = hold.current;
    if (!current) return;
    if (Math.hypot(event.clientX - current.x, event.clientY - current.y) > 8) clearHold();
  }

  function select(label: string) {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    onSelect(label);
    setMenu(null);
  }

  function remove(label: string) {
    if (favourites.length <= 1) return;
    const index = favourites.indexOf(label);
    if (index < 0) return;
    const next = favourites.filter((item) => item !== label);
    onChange(next);
    if (label === active) onSelect(next[Math.min(index, next.length - 1)] ?? next[0]);
    setMenu(null);
  }

  function menuProps(label: string) {
    return {
      onPointerDown: (event: ReactPointerEvent) => startHold(event, label),
      onPointerMove: moveHold,
      onPointerUp: clearHold,
      onPointerCancel: clearHold,
      onContextMenu: (event: ReactMouseEvent) => {
        event.preventDefault();
        clearHold();
        swallowNextClick();
        openMenu(label, event.clientX, event.clientY);
      },
    };
  }

  const canRemove = favourites.length > 1 && menu != null && favourites.includes(menu.label);

  return (
    <>
      <div className="watch tf-mobile" ref={stripRef} aria-label="Timeframes">
        {mobileItems.map((label) => {
          const custom = favourites.includes(label) && !DEFAULT_FAVOURITES.includes(label);
          return (
            <button
              key={label}
              type="button"
              className={label === active ? "pair on" : "pair"}
              aria-pressed={label === active}
              onClick={() => select(label)}
              {...(custom ? menuProps(label) : {})}
            >
              <span>{label}</span>
            </button>
          );
        })}
        <form
          className={error ? "pair tf-custom bad" : "pair tf-custom"}
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <span>Custom</span>
          <input
            aria-label="Custom timeframe"
            placeholder="3m"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setError("");
            }}
          />
          {error ? <small>{error}</small> : null}
        </form>
      </div>
      <div className="chips tf-desktop">
        {shown.map((label) => {
          const index = favourites.indexOf(label);
          return (
            <span
              key={label}
              className={label === active ? "chip on" : "chip"}
              draggable={index >= 0}
              onDragStart={(event) => {
                clearHold();
                event.dataTransfer.setData("text/plain", String(index));
              }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                move(Number(event.dataTransfer.getData("text/plain")), index);
              }}
              {...(index >= 0 ? menuProps(label) : {})}
            >
              <button type="button" onClick={() => select(label)}>
                {label}
              </button>
            </span>
          );
        })}
        <form
          className="adder"
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <input
            aria-label="Add timeframe"
            placeholder="3m"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button className="ghost" type="submit">
            Add
          </button>
        </form>
        {error ? <span className="hint">{error}</span> : null}
      </div>
      {menu ? (
        <div ref={menuRef} className="tf-menu" role="menu" aria-label={`Timeframe ${menu.label}`} style={{ left: menu.x, top: menu.y }}>
          <button type="button" role="menuitem" disabled={!canRemove} onClick={() => remove(menu.label)}>
            Remove
          </button>
        </div>
      ) : null}
    </>
  );
}

function mobileTimeframes(favourites: string[], active: string): string[] {
  const items = [...DEFAULT_FAVOURITES];
  for (const label of favourites) {
    if (!items.includes(label)) items.push(label);
  }
  if (active && !items.includes(active)) items.push(active);
  return items;
}
