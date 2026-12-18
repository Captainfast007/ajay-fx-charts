"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { Drawing, DrawingKind } from "@/lib/drawings/model";

export type DrawingTool = "cursor" | DrawingKind;

const TOOLS: { id: DrawingTool; label: string; glyph: string }[] = [
  { id: "cursor", label: "Select", glyph: "↖" },
  { id: "hline", label: "Horizontal line", glyph: "—" },
  { id: "trend", label: "Trend line", glyph: "╱" },
  { id: "ray", label: "Ray", glyph: "→" },
  { id: "rect", label: "Rectangle", glyph: "▭" },
  { id: "fib", label: "Fibonacci", glyph: "φ" },
  { id: "text", label: "Text", glyph: "T" },
];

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
  const rootRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  // The grip is only shown on phones, where the bar floats and can be moved.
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

  return (
    <div
      ref={rootRef}
      className="draw-tools"
      role="toolbar"
      aria-label="Drawing tools"
      data-sel={props.selected ? "true" : "false"}
      style={offset.x !== 0 || offset.y !== 0 ? { transform: `translate(${offset.x}px, ${offset.y}px)` } : undefined}
    >
      <div className="draw-grip" aria-hidden="true" onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
        <svg width="18" height="10" viewBox="0 0 18 10" fill="currentColor">
          <circle cx="3" cy="2" r="1.3" />
          <circle cx="9" cy="2" r="1.3" />
          <circle cx="15" cy="2" r="1.3" />
          <circle cx="3" cy="8" r="1.3" />
          <circle cx="9" cy="8" r="1.3" />
          <circle cx="15" cy="8" r="1.3" />
        </svg>
      </div>
      {TOOLS.map((tool) => (
        <button
          key={tool.id}
          type="button"
          className={props.tool === tool.id ? "draw-btn on" : "draw-btn"}
          aria-label={tool.label}
          aria-pressed={props.tool === tool.id}
          title={tool.label}
          onClick={() => props.onTool(tool.id)}
        >
          {tool.glyph}
        </button>
      ))}
      <button type="button" className={props.magnet ? "draw-btn draw-sec on" : "draw-btn draw-sec"} aria-label="Magnet" aria-pressed={props.magnet} title="Snap to OHLC" onClick={() => props.onMagnet(!props.magnet)}>
        ⌖
      </button>
      <button type="button" className="draw-btn draw-sec" aria-label="Undo" title="Undo" disabled={!props.canUndo} onClick={props.onUndo}>
        ↩
      </button>
      <button type="button" className="draw-btn" aria-label="Delete drawing" title="Delete" disabled={!props.selected} onClick={props.onDelete}>
        ⌫
      </button>
      <button type="button" className="draw-btn draw-sec" aria-label="Remove all on this pair" title="Remove all on this pair" onClick={props.onClear}>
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
      {props.selected?.kind === "hline" ? (
        <button type="button" className="draw-btn alert-from-line" aria-label="Create alert at this price" title="Create alert at this price" onClick={props.onCreateAlert}>
          ⚑
        </button>
      ) : null}
    </div>
  );
}
