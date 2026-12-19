"use client";

import { useState } from "react";
import { ChevronDownIcon, ChevronUpIcon, LatestIcon, UndoIcon } from "@/components/mobile/shared";

export type CustomIndicatorLegendItem = { id: string; name: string; error?: string };

export type Ohlc = { time: string; open: string; high: string; low: string; close: string; volume?: string };

type Props = {
  title: string;
  badge: string;
  live: boolean;
  price: string;
  change: string;
  tone: "up" | "down" | "flat";
  legend: string[];
  /** Custom indicator names, shown after the built-in legend. Optional. */
  customLegend?: CustomIndicatorLegendItem[];
  ohlc: Ohlc | null;
  canUndo: boolean;
  placing: boolean;
  onUndo: () => void;
  onLatest: () => void;
  onCancelPlace: () => void;
};

/** Mobile-only chart chrome. Hidden by CSS at 768px and wider. */
export function ChartOverlay(props: Props) {
  const [open, setOpen] = useState(true);
  const { ohlc } = props;
  const custom = props.customLegend ?? [];
  return (
    <>
      <div className="m-overlay">
        <div className="m-title">
          <span className="m-badge" aria-hidden="true">
            {props.badge}
          </span>
          <strong>{props.title}</strong>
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
            <span>{ohlc.time}</span>
            <span>O <strong>{ohlc.open}</strong></span>
            <span>H <strong>{ohlc.high}</strong></span>
            <span>L <strong>{ohlc.low}</strong></span>
            <span>C <strong>{ohlc.close}</strong></span>
            {ohlc.volume ? <span>V <strong>{ohlc.volume}</strong></span> : null}
          </div>
        ) : null}
        {open ? props.legend.map((item) => (
          <span key={item} className="m-legend">
            {item}
          </span>
        )) : null}
        {open ? custom.map((item) => (
          <span key={`custom-${item.id}`} className="m-legend" title={item.error}>
            {item.name}
            {item.error ? " ⚠" : ""}
          </span>
        )) : null}
        {props.legend.length || custom.length ? (
          <button type="button" className="m-legend-toggle" aria-expanded={open} aria-label={open ? "Hide indicator legend" : "Show indicator legend"} onClick={() => setOpen(!open)}>
            {open ? <ChevronUpIcon /> : <ChevronDownIcon />}
          </button>
        ) : null}
      </div>
      <button type="button" className="m-corner m-undo" aria-label="Undo drawing" disabled={!props.canUndo} onClick={props.onUndo}>
        <UndoIcon />
      </button>
      <button type="button" className="m-corner m-latest" aria-label="Go to latest candle" onClick={props.onLatest}>
        <LatestIcon />
      </button>
      {props.placing ? (
        <button type="button" className="m-place" onClick={props.onCancelPlace}>
          Tap the chart to set the alert level · Cancel
        </button>
      ) : null}
    </>
  );
}
