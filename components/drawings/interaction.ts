import type { IChartApi } from "lightweight-charts";
import type { DrawingTool } from "@/components/drawings/DrawingToolbar";

/** Pan and zoom stay off while a tool is armed or a drawing is selected. */
export function chartPanLocked(tool: DrawingTool, selectedId: number | null): boolean {
  return tool !== "cursor" || selectedId != null;
}

export function applyChartInteraction(chart: IChartApi, locked: boolean): void {
  chart.applyOptions({
    handleScroll: !locked,
    handleScale: !locked,
    kineticScroll: locked ? { mouse: false, touch: false } : { mouse: false, touch: true },
  });
}
