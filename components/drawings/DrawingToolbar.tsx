"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { Drawing, DrawingKind } from "@/lib/drawings/model";
import { DrawingsPicker } from "@/components/drawings/DrawingsPicker";
import { toolInfo, useFavoriteTools } from "@/components/drawings/drawingTools";

export type DrawingTool = "cursor" | DrawingKind;

type Props = {
  tool: DrawingTool;
  magnet: boolean;
  canUndo: boolean;
  selected: Drawing | null;
  label: string;
  onTool: (tool: DrawingTool) => void;
  onMagnet: (on: boolean) => void;
  onUndo: () => void;
  onDelete: () => void;
  onClear: () => void;
  onColor: (color: string) => void;
  onWidth: (width: number) => void;
  onOpacity: (opacity: number) => void;
  onLabel: (text: string) => void;
  onCreateAlert: () => void;
  onDone?: () => void;
  pickerOpen: boolean;
  onOpenPicker: () => void;
  onClosePicker: () => void;
};

type Drag = { x: number; y: number; ox: number; oy: number; minX: number; maxX: number; minY: number; maxY: number };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function DrawingToolbar(props: Props) {
  const color = props.selected?.color ?? "#e2b657";
  const width = props.selected?.lineWidth ?? 2;
  const opacity = props.selected?.fillOpacity ?? 0.16;
  const showOpacity = props.selected?.kind === "rect" || props.tool === "rect";
  const showLabel = props.tool === "text" || props.selected?.kind === "text";
  const favs = useFavoriteTools();
  const rootRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  // The dock floats over the chart and can be dragged by its padding.
  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const root = rootRef.current;
    const host = root?.offsetParent;
    if (!root || !(host instanceof HTMLElement)) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const box = root.getBoundingClientRect();
    const area = host.getBoundingClientRect();
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      ox: offset.x,
      oy: offset.y,
      minX: offset.x - (box.left - area.left),
      maxX: offset.x + (area.right - box.right),
      minY: offset.y - (box.top - area.top),
      maxY: offset.y + (area.bottom - box.bottom),
    };
  }

  function moveDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    setOffset({
      x: clamp(d.ox + event.clientX - d.x, d.minX, d.maxX),
      y: clamp(d.oy + event.clientY - d.y, d.minY, d.maxY),
    });
  }

  function endDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  const favorites = favs.favorites.map((id) => toolInfo(id)).filter((item) => item != null);
  const armed = props.tool !== "cursor";
  const idle = !armed && !props.selected;

  function pick(id: DrawingKind) {
    props.onTool(id);
    props.onClosePicker();
  }

  function startDockDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("button, input, select, label")) return;
    startDrag(event);
  }

  return (
    <>
      <div
        ref={rootRef}
        className="draw-dock"
        data-sel={props.selected ? "true" : "false"}
        style={offset.x !== 0 || offset.y !== 0 ? { transform: `translate(${offset.x}px, ${offset.y}px)` } : undefined}
        onPointerDown={startDockDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div className="draw-style" role="toolbar" aria-label="Drawing options" data-idle={idle ? "true" : "false"}>
          {showOpacity || showLabel ? (
            <div className="draw-fly">
              {showOpacity ? (
                <input
                  className="draw-opacity"
                  aria-label="Fill opacity"
                  type="range"
                  min={0}
                  max={0.6}
                  step={0.04}
                  value={opacity}
                  onChange={(event) => props.onOpacity(Number(event.target.value))}
                />
              ) : null}
              {showLabel ? (
                <input className="draw-label" aria-label="Label text" value={props.label} maxLength={80} onChange={(event) => props.onLabel(event.target.value)} />
              ) : null}
            </div>
          ) : null}
          <button type="button" className={props.magnet ? "draw-btn on" : "draw-btn"} aria-label="Magnet" aria-pressed={props.magnet} title="Snap to OHLC" onClick={() => props.onMagnet(!props.magnet)}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 4v7a6 6 0 0 0 12 0V4" />
              <path d="M4 4h4M16 4h4M4 8h4M16 8h4" />
            </svg>
          </button>
          <button type="button" className="draw-btn" aria-label="Undo" title="Undo" disabled={!props.canUndo} onClick={props.onUndo}>
            ↩
          </button>
          <button type="button" className="draw-btn" aria-label="Delete drawing" title="Delete" disabled={!props.selected} onClick={props.onDelete}>
            ⌫
          </button>
          <button type="button" className="draw-btn" aria-label="Remove all on this pair" title="Remove all on this pair" onClick={props.onClear}>
            ⌧
          </button>
          <label className="draw-color" title="Colour">
            <span className="sr">Colour</span>
            <input type="color" value={color} aria-label="Drawing colour" onChange={(event) => props.onColor(event.target.value)} />
          </label>
          <select className="draw-width" aria-label="Line width" value={width} onChange={(event) => props.onWidth(Number(event.target.value))}>
            {[1, 2, 3, 4].map((size) => (
              <option key={size} value={size}>
                {size}px
              </option>
            ))}
          </select>
          {props.selected?.kind === "hline" ? (
            <button type="button" className="draw-btn alert-from-line" aria-label="Create alert at this price" title="Create alert at this price" onClick={props.onCreateAlert}>
              ⚑
            </button>
          ) : null}
          {props.selected && props.onDone ? (
            <button type="button" className="draw-btn draw-done" aria-label="Done editing drawing" title="Done" onClick={props.onDone}>
              ✓
            </button>
          ) : null}
        </div>
        <div className="draw-tools" role="toolbar" aria-label="Favorite drawing tools">
          <span className="d-grip" aria-hidden="true">⠿</span>
          <button type="button" className="draw-btn draw-open" aria-label="All drawing tools" aria-pressed={props.pickerOpen} title="All drawing tools" onClick={props.pickerOpen ? props.onClosePicker : props.onOpenPicker}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 3L8 18.5z" />
              <path d="M14.5 6l3.5 3.5" />
            </svg>
          </button>
          {favorites.map((item) => (
            <button
              key={item.id}
              type="button"
              className={props.tool === item.id ? "draw-btn on" : "draw-btn"}
              aria-label={item.label}
              aria-pressed={props.tool === item.id}
              title={item.label}
              onClick={() => props.onTool(props.tool === item.id ? "cursor" : item.id)}
            >
              {item.icon}
            </button>
          ))}
        </div>
      </div>
      {props.pickerOpen ? <DrawingsPicker activeTool={props.tool} favorites={favs.favorites} onToggleFavorite={favs.toggle} onPick={pick} onClose={props.onClosePicker} /> : null}
    </>
  );
}
