// Canvas-only series primitive for custom indicator zones, bgcolor() bands and fills (M4A).
// Drawn behind the candles (zOrder "bottom"). It adds no DOM and no listeners, and has no hitTest,
// so it can never capture pointer events or interfere with the pan-lock / drawing gestures.

import type { CanvasRenderingTarget2D } from "fancy-canvas";
import type {
  IChartApiBase,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";
import { lowerBound, type OverlayLayer } from "./customMapping";

export class CustomZonesPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApiBase<Time> | null = null;
  private series: ISeriesApi<SeriesType, Time> | null = null;
  private requestUpdate: () => void = () => {};
  private layers: OverlayLayer[] = [];
  private readonly views: readonly IPrimitivePaneView[];

  constructor() {
    const renderer: IPrimitivePaneRenderer = { draw: (target) => this.draw(target) };
    this.views = [{ zOrder: () => "bottom", renderer: () => renderer }];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart;
    this.series = param.series;
    this.requestUpdate = param.requestUpdate;
    this.requestUpdate();
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdate = () => {};
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }

  setLayers(layers: OverlayLayer[]): void {
    this.layers = layers;
    this.requestUpdate();
  }

  hasLayers(): boolean {
    return this.layers.length > 0;
  }

  private draw(target: CanvasRenderingTarget2D): void {
    const chart = this.chart;
    const series = this.series;
    if (!chart || !series || !this.layers.length) return;
    const timeScale = chart.timeScale();
    const visible = timeScale.getVisibleRange();
    const xAt = (time: number): number | null => timeScale.timeToCoordinate(time as Time);
    target.useBitmapCoordinateSpace((scope) => {
      const ctx = scope.context;
      const hr = scope.horizontalPixelRatio;
      const vr = scope.verticalPixelRatio;
      const width = scope.mediaSize.width;
      const height = scope.mediaSize.height;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, scope.bitmapSize.width, scope.bitmapSize.height);
      ctx.clip();
      for (const layer of this.layers) {
        const { times } = layer;
        if (!times.length) continue;
        const from = visible ? Math.max(0, lowerBound(times, Number(visible.from)) - 2) : 0;
        const to = visible ? Math.min(times.length - 1, lowerBound(times, Number(visible.to) + 1) + 1) : times.length - 1;
        // Bar centres for the visible slice (plus one neighbour each side for band edges).
        const xs = new Map<number, number | null>();
        const x = (index: number): number | null => {
          if (index < 0 || index >= times.length) return null;
          if (!xs.has(index)) xs.set(index, xAt(times[index]));
          return xs.get(index) ?? null;
        };

        if (layer.bg) {
          for (let i = from; i <= to; i++) {
            const color = layer.bg[i];
            if (typeof color !== "string" || !color) continue;
            const c = x(i);
            if (c == null) continue;
            const prev = x(i - 1);
            const next = x(i + 1);
            const half = next != null ? (next - c) / 2 : prev != null ? (c - prev) / 2 : 3;
            const left = prev != null ? (c + prev) / 2 : c - half;
            const right = next != null ? (c + next) / 2 : c + half;
            const l = Math.round(left * hr);
            const r = Math.round(right * hr);
            ctx.fillStyle = color;
            ctx.fillRect(l, 0, Math.max(1, r - l), Math.round(height * vr));
          }
        }

        for (const fill of layer.fills) {
          ctx.fillStyle = fill.color;
          let i = from;
          while (i <= to) {
            if (!usable(fill.a[i]) || !usable(fill.b[i]) || x(i) == null) {
              i++;
              continue;
            }
            const run: number[] = [];
            while (i <= to && usable(fill.a[i]) && usable(fill.b[i]) && x(i) != null) {
              run.push(i);
              i++;
            }
            if (run.length < 2) continue;
            ctx.beginPath();
            let started = false;
            for (const k of run) {
              const y = series.priceToCoordinate(fill.a[k] as number);
              const cx = x(k);
              if (y == null || cx == null) continue;
              if (!started) ctx.moveTo(cx * hr, y * vr);
              else ctx.lineTo(cx * hr, y * vr);
              started = true;
            }
            for (let r = run.length - 1; r >= 0; r--) {
              const k = run[r];
              const y = series.priceToCoordinate(fill.b[k] as number);
              const cx = x(k);
              if (y == null || cx == null) continue;
              ctx.lineTo(cx * hr, y * vr);
            }
            ctx.closePath();
            ctx.fill();
          }
        }

        for (const zone of layer.zones) {
          const x0 = xAt(zone.startTime);
          const x1 = zone.extendRight ? width : xAt(zone.endTime);
          const y0 = series.priceToCoordinate(zone.top);
          const y1 = series.priceToCoordinate(zone.bottom);
          if (x0 == null || x1 == null || y0 == null || y1 == null) continue;
          const left = Math.min(x0, x1);
          const right = Math.max(x0, x1);
          if (right < 0 || left > width) continue;
          const top = Math.min(y0, y1);
          const bottom = Math.max(y0, y1);
          const px = Math.round(left * hr);
          const py = Math.round(top * vr);
          const pw = Math.max(1, Math.round(right * hr) - px);
          const ph = Math.max(1, Math.round(bottom * vr) - py);
          ctx.fillStyle = zone.fillColor;
          ctx.fillRect(px, py, pw, ph);
          if (zone.borderColor) {
            ctx.strokeStyle = zone.borderColor;
            ctx.lineWidth = Math.max(1, Math.round(Math.min(hr, vr)));
            ctx.strokeRect(px + 0.5, py + 0.5, Math.max(0, pw - 1), Math.max(0, ph - 1));
          }
          if (zone.label) {
            ctx.fillStyle = zone.borderColor ?? "#d1d4dc";
            ctx.font = `${Math.round(11 * vr)}px IBM Plex Sans, sans-serif`;
            ctx.textBaseline = "top";
            ctx.textAlign = "left";
            ctx.fillText(zone.label, px + Math.round(4 * hr), py + Math.round(3 * vr));
          }
        }
      }
      ctx.restore();
    });
  }
}

function usable(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
