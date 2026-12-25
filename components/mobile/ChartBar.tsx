"use client";

import { AlertBellIcon, IndicatorsIcon, MoreIcon, PencilIcon, badgeStyle, monogram } from "@/components/mobile/shared";

type Props = {
  symbol: string;
  interval: string;
  drawOpen: boolean;
  hasAlert: boolean;
  onSymbol: () => void;
  onTimeframe: () => void;
  onDraw: () => void;
  onIndicators: () => void;
  onAlert?: () => void;
  onMore: () => void;
};

/** TradingView mobile-style floating bottom chart pills. */
export function ChartBar(props: Props) {
  return (
    <div className="m-bar">
      <div className="m-pill m-pill-sym">
        <button type="button" className="m-sym" aria-label={`Symbol ${props.symbol}`} onClick={props.onSymbol}>
          <span className="m-badge sm" style={badgeStyle(props.symbol)} aria-hidden="true">
            {monogram(props.symbol)}
          </span>
          <span className="m-sym-code">{props.symbol}</span>
        </button>
        <i className="m-pill-sep" aria-hidden="true" />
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
        {props.onAlert ? (
          <button type="button" aria-label="Create alert" onClick={props.onAlert}>
            <AlertBellIcon />
            {props.hasAlert ? <i className="m-dot" aria-hidden="true" /> : null}
          </button>
        ) : null}
        <button type="button" aria-label="More: alerts and chart options" onClick={props.onMore}>
          <MoreIcon />
          {!props.onAlert && props.hasAlert ? <i className="m-dot" aria-hidden="true" /> : null}
        </button>
      </div>
    </div>
  );
}
