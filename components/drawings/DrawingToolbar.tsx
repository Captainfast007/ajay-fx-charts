"use client";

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

export function DrawingToolbar(props: Props) {
  const color = props.selected?.color ?? "#e2b657";
  const width = props.selected?.lineWidth ?? 2;
  const opacity = props.selected?.fillOpacity ?? 0.16;
  return (
    <div className="draw-tools" role="toolbar" aria-label="Drawing tools">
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
      <button type="button" className={props.magnet ? "draw-btn on" : "draw-btn"} aria-label="Magnet" aria-pressed={props.magnet} title="Snap to OHLC" onClick={() => props.onMagnet(!props.magnet)}>
        ⌖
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
      {props.selected?.kind === "rect" || props.tool === "rect" ? (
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
      {props.tool === "text" || props.selected?.kind === "text" ? (
        <input className="draw-label" aria-label="Label text" value={props.label} maxLength={80} onChange={(event) => props.onLabel(event.target.value)} />
      ) : null}
      {props.selected?.kind === "hline" ? (
        <button type="button" className="draw-btn alert-from-line" aria-label="Create alert at this price" title="Create alert at this price" onClick={props.onCreateAlert}>
          ⚑
        </button>
      ) : null}
    </div>
  );
}
