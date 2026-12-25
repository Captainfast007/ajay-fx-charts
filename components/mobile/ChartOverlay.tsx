"use client";

import { useState } from "react";
import { ChevronDownIcon, ChevronUpIcon, LatestIcon, UndoIcon, badgeStyle } from "@/components/mobile/shared";
import type { DrawingTool } from "@/components/drawings/DrawingToolbar";

export type CustomIndicatorLegendItem = { id: string; name: string; error?: string; onRemove?: () => void };
export type BuiltinLegendItem = { id: string; label: string; onRemove?: () => void };
export type Ohlc = { time: string; open: string; high: string; low: string; close: string; volume?: string };

const TOOL_HINTS: Record<string, string> = {
  trend: "Trend line · Tap start & end points",
  ray: "Ray · Tap origin & direction point",
  hline: "Horizontal line · Tap chart to place",
  fib: "Fib retracement · Tap swing high & low",
  rect: "Rectangle · Tap opposite corners",
  text: "Text · Tap chart to place note",
};

type Props = {
  symbol?: string;
  interval?: string;
  title: string;
  badge: string;
  live: boolean;
  loading?: boolean;
  scrolledBack?: boolean;
  activeTool?: DrawingTool;
  price: string;
  change: string;
  tone: "up" | "down" | "flat";
  legend: string[];
  legendItems?: BuiltinLegendItem[];
  /** Custom indicator names, shown after the built-in legend. Optional. */
  customLegend?: CustomIndicatorLegendItem[];
  ohlc: Ohlc | null;
  canUndo: boolean;
  placing: boolean;
  onUndo: () => void;
  onLatest: () => void;
  onCancelPlace: () => void;
  onCancelTool?: () => void;
};

/** Mobile-only chart chrome. Hidden by CSS at 768px and wider. */
export function ChartOverlay(props: Props) {
  const [open, setOpen] = useState(true);
  const { ohlc } = props;
  const custom = props.customLegend ?? [];
  const builtins: BuiltinLegendItem[] = props.legendItems ?? props.legend.map((label) => ({ id: label, label }));
  const symKey = props.symbol ?? props.badge;
  const toolHint = props.activeTool && props.activeTool !== "cursor" ? TOOL_HINTS[props.activeTool] : null;
  const hasLegend = builtins.length > 0 || custom.length > 0;

  return (
    <>
      {props.loading ? <div className="m-loading-bar" role="progressbar" aria-label="Loading chart data" /> : null}
      <div className="m-overlay">
        <div className="m-title">
          <span className="m-badge" style={badgeStyle(symKey)} aria-hidden="true">
            {props.badge}
          </span>
          <strong>{props.title}</strong>
          {props.interval ? <span className="m-tf-tag">{props.interval}</span> : null}
          <span className="m-live" data-live={props.live} title={props.live ? "Live" : "Waiting for data"}>
            <i />
          </span>
        </div>
        <div className={`m-price ${props.tone === "flat" ? "" : props.tone}`}>
          <b>{props.price}</b>
          {props.change ? <span>{props.change}</span> : null}
        </div>
        {ohlc ? (
          <div className="m-ohlc">
            <span>O <strong>{ohlc.open}</strong></span>
            <span>H <strong>{ohlc.high}</strong></span>
            <span>L <strong>{ohlc.low}</strong></span>
            <span>C <strong>{ohlc.close}</strong></span>
            {ohlc.volume ? <span>V <strong>{ohlc.volume}</strong></span> : null}
          </div>
        ) : null}
        {open && hasLegend ? (
          <div className="m-legend-list">
            {builtins.map((item) => (
              <span key={item.id} className="m-legend m-legend-chip">
                <span>{item.label}</span>
                {item.onRemove ? (
                  <button
                    type="button"
                    className="m-legend-x"
                    aria-label={`Remove ${item.label}`}
                    onClick={item.onRemove}
                  >
                    ×
                  </button>
                ) : null}
              </span>
            ))}
            {custom.map((item) => (
              <span key={`custom-${item.id}`} className="m-legend m-legend-chip" title={item.error}>
                <span>
                  {item.name}
                  {item.error ? " ⚠" : ""}
                </span>
                {item.onRemove ? (
                  <button
                    type="button"
                    className="m-legend-x"
                    aria-label={`Hide ${item.name}`}
                    onClick={item.onRemove}
                  >
                    ×
                  </button>
                ) : null}
              </span>
            ))}
          </div>
        ) : null}
        {hasLegend ? (
          <button
            type="button"
            className="m-legend-toggle"
            aria-expanded={open}
            aria-label={open ? "Hide indicator legend" : "Show indicator legend"}
            onClick={() => setOpen(!open)}
          >
            {open ? <ChevronUpIcon /> : <ChevronDownIcon />}
          </button>
        ) : null}
      </div>
      {props.canUndo ? (
        <button type="button" className="m-corner m-undo" aria-label="Undo drawing" onClick={props.onUndo}>
          <UndoIcon />
        </button>
      ) : null}
      {props.scrolledBack ? (
        <button type="button" className="m-corner m-latest" aria-label="Go to latest candle" onClick={props.onLatest}>
          <LatestIcon />
        </button>
      ) : null}
      {props.placing ? (
        <button type="button" className="m-place" onClick={props.onCancelPlace}>
          Tap the chart to set the alert level · Cancel
        </button>
      ) : toolHint ? (
        <div className="m-guide" role="status">
          <span>{toolHint}</span>
          {props.onCancelTool ? (
            <button type="button" className="m-guide-cancel" onClick={props.onCancelTool}>
              Cancel
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
