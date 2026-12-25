"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { AlertBellIcon, IndicatorsIcon, MoreIcon, PencilIcon, badgeStyle, monogram } from "@/components/mobile/shared";
import {
  indexAfterDrag,
  reelNeighbors,
  releaseIndex,
  shouldSuppressTap,
  stepsFromDrag,
  wrapIndex,
} from "@/lib/mobileSlide";

type Props = {
  symbol: string;
  interval: string;
  symbolOrder: string[];
  timeframeOrder: string[];
  drawOpen: boolean;
  hasAlert: boolean;
  onSymbol: () => void;
  onTimeframe: () => void;
  onSymbolChange: (symbol: string) => void;
  onTimeframeChange: (interval: string) => void;
  onDraw: () => void;
  onIndicators: () => void;
  onAlert?: () => void;
  onMore: () => void;
};

type SlideKind = "symbol" | "timeframe";

type DragState = {
  kind: SlideKind;
  pointerId: number;
  startY: number;
  startIndex: number;
  items: string[];
  index: number;
  stepped: boolean;
  dy: number;
};

function buzz() {
  try {
    navigator.vibrate?.(8);
  } catch {
    /* vibration is optional */
  }
}

/** TradingView mobile-style floating bottom chart pills, with vertical slide to switch symbol or timeframe. */
export function ChartBar(props: Props) {
  const drag = useRef<DragState | null>(null);
  const suppressClick = useRef(false);
  const [reel, setReel] = useState<{ kind: SlideKind; index: number; items: string[]; offset: number } | null>(null);
  const [slideDir, setSlideDir] = useState<{ kind: SlideKind; dir: "up" | "down" } | null>(null);

  function itemsFor(kind: SlideKind): string[] {
    if (kind === "symbol") {
      const list = props.symbolOrder.length ? props.symbolOrder : [props.symbol];
      return list.includes(props.symbol) ? list : [props.symbol, ...list];
    }
    const list = props.timeframeOrder.length ? props.timeframeOrder : [props.interval];
    return list.includes(props.interval) ? list : [...list, props.interval];
  }

  function currentValue(kind: SlideKind): string {
    return kind === "symbol" ? props.symbol : props.interval;
  }

  function start(kind: SlideKind, event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const items = itemsFor(kind);
    const startIndex = Math.max(0, items.indexOf(currentValue(kind)));
    drag.current = {
      kind,
      pointerId: event.pointerId,
      startY: event.clientY,
      startIndex,
      items,
      index: startIndex,
      stepped: false,
      dy: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: ReactPointerEvent<HTMLButtonElement>) {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dy = event.clientY - state.startY;
    state.dy = dy;
    const nextIndex = indexAfterDrag(state.startIndex, dy, state.items.length);
    const steppedNow = stepsFromDrag(dy) !== 0;
    if (nextIndex !== state.index) {
      state.index = nextIndex;
      state.stepped = true;
      buzz();
    } else if (steppedNow) {
      state.stepped = true;
    }
    if (Math.abs(dy) >= 6 || state.stepped) {
      const within = ((dy % 32) + 32) % 32;
      const offset = dy < 0 ? -Math.min(10, within / 3) : Math.min(10, (32 - within) / 3);
      setReel({ kind: state.kind, index: state.index, items: state.items, offset });
    }
  }

  function finish(event: ReactPointerEvent<HTMLButtonElement>, cancelled: boolean) {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setReel(null);
    if (cancelled) return;
    const dy = event.clientY - state.startY;
    const suppress = shouldSuppressTap(dy, state.stepped);
    if (suppress) suppressClick.current = true;
    const nextIndex = releaseIndex(state.startIndex, dy, state.items.length, state.stepped);
    const next = state.items[wrapIndex(nextIndex, state.items.length)];
    if (!next || next === currentValue(state.kind)) return;
    if (!state.stepped && Math.abs(dy) < 22) return;
    buzz();
    setSlideDir({ kind: state.kind, dir: dy < 0 ? "up" : "down" });
    window.setTimeout(() => setSlideDir(null), 220);
    if (state.kind === "symbol") props.onSymbolChange(next);
    else props.onTimeframeChange(next);
  }

  function click(kind: SlideKind) {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (kind === "symbol") props.onSymbol();
    else props.onTimeframe();
  }

  const neighbors = reel ? reelNeighbors(reel.items, reel.index) : null;

  return (
    <div className="m-bar">
      <div className="m-pill m-pill-sym">
        {reel && neighbors ? (
          <div className={`m-reel m-reel-${reel.kind}`} aria-hidden="true" style={{ transform: `translateY(${reel.offset}px)` }}>
            <span className="m-reel-side">{neighbors.prev}</span>
            <span className="m-reel-active">{neighbors.current}</span>
            <span className="m-reel-side">{neighbors.next}</span>
          </div>
        ) : null}
        <button
          type="button"
          className="m-sym"
          aria-label={`Symbol ${props.symbol}. Slide up or down to switch symbol`}
          onClick={() => click("symbol")}
          onPointerDown={(event) => start("symbol", event)}
          onPointerMove={move}
          onPointerUp={(event) => finish(event, false)}
          onPointerCancel={(event) => finish(event, true)}
        >
          <span className="m-badge sm" style={badgeStyle(props.symbol)} aria-hidden="true">
            {monogram(props.symbol)}
          </span>
          <span className={slideDir?.kind === "symbol" ? `m-sym-code m-slide-${slideDir.dir}` : "m-sym-code"}>{props.symbol}</span>
        </button>
        <i className="m-pill-sep" aria-hidden="true" />
        <button
          type="button"
          className="m-tf"
          aria-label={`Timeframe ${props.interval}. Slide up or down to switch timeframe`}
          onClick={() => click("timeframe")}
          onPointerDown={(event) => start("timeframe", event)}
          onPointerMove={move}
          onPointerUp={(event) => finish(event, false)}
          onPointerCancel={(event) => finish(event, true)}
        >
          <span className={slideDir?.kind === "timeframe" ? `m-slide-${slideDir.dir}` : undefined}>{props.interval}</span>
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
