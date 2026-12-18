"use client";

import { IndicatorsIcon, MoreIcon, PencilIcon, monogram } from "@/components/mobile/shared";

type Props = {
  symbol: string;
  interval: string;
  drawOpen: boolean;
  hasAlert: boolean;
  onSymbol: () => void;
  onTimeframe: () => void;
  onDraw: () => void;
  onIndicators: () => void;
  onMore: () => void;
};

/** Two floating pills under the chart, like TradingView mobile. */
export function ChartBar(props: Props) {
  return (
    <div className="m-bar">
      <div className="m-pill">
        <button type="button" className="m-sym" aria-label={`Symbol ${props.symbol}`} onClick={props.onSymbol}>
          <span className="m-badge lg" aria-hidden="true">
            {monogram(props.symbol)}
          </span>
          {props.symbol}
        </button>
        <button type="button" className="m-tf" aria-label={`Timeframe ${props.interval}`} onClick={props.onTimeframe}>
          {props.interval}
        </button>
      </div>
      <div className="m-pill m-pill-tools" role="toolbar" aria-label="Chart tools">
        <button type="button" className={props.drawOpen ? "on" : ""} aria-pressed={props.drawOpen} aria-label="Drawing tools" onClick={props.onDraw}>
          <PencilIcon />
        </button>
        <button type="button" aria-label="Indicators" onClick={props.onIndicators}>
          <IndicatorsIcon />
        </button>
        <button type="button" aria-label="More: alerts and chart options" onClick={props.onMore}>
          <MoreIcon />
          {props.hasAlert ? <i className="m-dot" aria-hidden="true" /> : null}
        </button>
      </div>
    </div>
  );
}
