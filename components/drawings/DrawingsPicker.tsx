"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { DrawingKind } from "@/lib/drawings/model";
import { TOOL_CATALOG, TOOL_TABS, type ToolTab } from "@/components/drawings/drawingTools";

type PickerTab = "favorites" | ToolTab;

type Props = {
  activeTool: string;
  favorites: readonly DrawingKind[];
  onToggleFavorite: (id: DrawingKind) => void;
  onPick: (id: DrawingKind) => void;
  onClose: () => void;
};

function Star({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="m12 2.8 2.7 6 6.5.6-4.9 4.3 1.5 6.4L12 16.6l-5.8 3.5 1.5-6.4L2.8 9.4l6.5-.6z" />
    </svg>
  );
}

/** TradingView-style "Drawings" panel: Favorites + category pills, 3-column grid, swipe-down to dismiss on mobile. */
export function DrawingsPicker(props: Props) {
  const [tab, setTab] = useState<PickerTab>("lines");
  const [dragY, setDragY] = useState(0);
  const swipe = useRef<{ y: number; t: number } | null>(null);
  const tools =
    tab === "favorites"
      ? TOOL_CATALOG.filter((item) => props.favorites.includes(item.id))
      : TOOL_CATALOG.filter((item) => item.tab === tab);
  const { onClose } = props;

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function startSwipe(event: ReactPointerEvent<HTMLElement>) {
    if ((event.target as HTMLElement).closest("button")) return;
    swipe.current = { y: event.clientY, t: Date.now() };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveSwipe(event: ReactPointerEvent<HTMLElement>) {
    if (!swipe.current) return;
    const dy = Math.max(0, event.clientY - swipe.current.y);
    setDragY(dy);
  }

  function endSwipe(event: ReactPointerEvent<HTMLElement>) {
    if (!swipe.current) return;
    const dy = Math.max(0, event.clientY - swipe.current.y);
    const dt = Math.max(1, Date.now() - swipe.current.t);
    swipe.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (dy > 72 || (dy > 28 && dy / dt > 0.45)) {
      setDragY(0);
      onClose();
    } else {
      setDragY(0);
    }
  }

  return (
    <>
      <div className="dp-back" aria-hidden="true" onClick={onClose} />
      <div
        className="dp"
        role="dialog"
        aria-label="Drawings"
        style={dragY > 0 ? { transform: `translateY(${dragY}px)`, transition: "none" } : undefined}
      >
        <div
          className="dp-drag-zone"
          onPointerDown={startSwipe}
          onPointerMove={moveSwipe}
          onPointerUp={endSwipe}
          onPointerCancel={endSwipe}
        >
          <div className="dp-grab" aria-hidden="true" />
          <header className="dp-head">
            <h2>Drawings</h2>
            <button type="button" className="dp-close" aria-label="Close drawings" onClick={props.onClose}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M5.5 5.5l13 13M18.5 5.5l-13 13" />
              </svg>
            </button>
          </header>
        </div>
        <div className="dp-tabs" role="tablist" aria-label="Drawing categories">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "favorites"}
            className={tab === "favorites" ? "dp-tab on" : "dp-tab"}
            onClick={() => setTab("favorites")}
          >
            ★ Favorites ({props.favorites.length})
          </button>
          {TOOL_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={tab === item.id ? "dp-tab on" : "dp-tab"}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="dp-grid" role="tabpanel">
          {tools.length === 0 ? (
            <p className="dp-empty">Star any tool to pin it to Favorites.</p>
          ) : null}
          {tools.map((item) => {
            const starred = props.favorites.includes(item.id);
            return (
              <div key={item.id} className="dp-card" data-active={props.activeTool === item.id ? "true" : "false"}>
                <button type="button" className="dp-pick" onClick={() => props.onPick(item.id)}>
                  <span className="dp-icon">{item.icon}</span>
                  <span className="dp-label">{item.label}</span>
                </button>
                <button
                  type="button"
                  className="dp-star"
                  data-on={starred ? "true" : "false"}
                  aria-pressed={starred}
                  aria-label={starred ? `Remove ${item.label} from favorites` : `Add ${item.label} to favorites`}
                  onClick={() => props.onToggleFavorite(item.id)}
                >
                  <Star filled={starred} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
