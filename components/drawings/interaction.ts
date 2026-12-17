import type { IChartApi, IPriceScaleApi } from "lightweight-charts";
import type { DrawingTool } from "@/components/drawings/DrawingToolbar";
import type { Hit } from "@/lib/drawings/geometry";

/** Pan and zoom stay off while a tool is armed or a drawing is selected. */
export function chartPanLocked(tool: DrawingTool, selectedId: number | null): boolean {
  return tool !== "cursor" || selectedId != null;
}

/**
 * Claim the pointer as soon as it lands on a drawing, handle, or price flag,
 * before React has committed `selectedId`. `gesture` covers the rest of the
 * drag, including the frames before that commit.
 */
export function shouldLockChart(input: {
  tool: DrawingTool;
  selectedId: number | null;
  hit: boolean;
  gesture: boolean;
}): boolean {
  return input.gesture || input.hit || chartPanLocked(input.tool, input.selectedId);
}

export type ChartTarget = { kind: "drawing"; id: number; handle: number | "body" } | { kind: "flag"; id: number };

/**
 * Price-scale flags sit on top of a horizontal line that shares their y.
 * A press on the scale should move the flag; a press in the pane should move
 * the drawing under it.
 */
export function pickChartTarget(input: {
  drawing: Hit | null;
  flagId: number | null;
  onPriceScale: boolean;
}): ChartTarget | null {
  if (input.onPriceScale && input.flagId != null) return { kind: "flag", id: input.flagId };
  if (input.drawing) return { kind: "drawing", id: input.drawing.id, handle: input.drawing.handle };
  if (input.flagId != null) return { kind: "flag", id: input.flagId };
  return null;
}

export function pointerSlop(pointerType: string): number {
  return pointerType === "touch" ? 16 : 8;
}

/** Price flags are taller than the 1px line they mark. */
export function priceFlagSlop(pointerType: string): number {
  return pointerType === "touch" ? 24 : 12;
}

export function blockChartEvent(event: Event): void {
  event.stopPropagation();
  event.stopImmediatePropagation();
  if (event.cancelable) event.preventDefault();
}

export function applyChartInteraction(chart: IChartApi, locked: boolean): void {
  chart.applyOptions({
    handleScroll: !locked,
    handleScale: !locked,
    kineticScroll: locked ? { mouse: false, touch: false } : { mouse: false, touch: true },
  });
}

type Range = { from: number; to: number };

function shifted(held: Range, now: Range): boolean {
  const span = Math.max(Math.abs(held.to - held.from), 1e-8);
  return Math.abs(held.from - now.from) > span * 0.0005 || Math.abs(held.to - now.to) > span * 0.0005;
}

export type ChartHold = { restore: () => void; release: () => void };

/**
 * Freeze the time and price ranges for the rest of a drawing or flag drag.
 * lightweight-charts scales the price pane when a finger lands on an axis
 * flag; putting the range back is what keeps that pane still if a touch
 * event still reaches the library.
 */
export function holdChartView(chart: IChartApi, priceScale: IPriceScaleApi): ChartHold {
  const logical = chart.timeScale().getVisibleLogicalRange();
  const price = priceScale.getVisibleRange();
  const autoScale = priceScale.options().autoScale;
  let restoring = false;
  let released = false;
  let frozePrice = false;

  const restore = () => {
    if (released || restoring) return;
    restoring = true;
    try {
      if (logical) {
        const now = chart.timeScale().getVisibleLogicalRange();
        if (now && shifted(logical, now)) chart.timeScale().setVisibleLogicalRange(logical);
      }
      if (price) {
        const now = priceScale.getVisibleRange();
        if (now && shifted(price, now)) {
          // setVisibleRange turns auto-scale off. Remember that so release can put it back.
          priceScale.setVisibleRange(price);
          frozePrice = true;
        }
      }
    } finally {
      restoring = false;
    }
  };

  const onLogical = () => restore();
  chart.timeScale().subscribeVisibleLogicalRangeChange(onLogical);
  const timer = window.setInterval(restore, 32);

  return {
    restore,
    release() {
      if (released) return;
      released = true;
      window.clearInterval(timer);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onLogical);
      if (frozePrice && autoScale) priceScale.setAutoScale(true);
    },
  };
}
