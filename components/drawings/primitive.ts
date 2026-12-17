import type { CanvasRenderingTarget2D } from "fancy-canvas";
import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
  UTCTimestamp,
} from "lightweight-charts";
import type { Placement } from "@/components/drawings/placement";
import { FIB_LEVELS, fibPrice, type Drawing, type DrawingPoint } from "@/lib/drawings/model";
import { interpolateTimeX, rayEnd, timeAtX, type Pixel } from "@/lib/drawings/geometry";

type Series = ISeriesApi<"Candlestick", Time>;

export class DrawingPrimitive implements ISeriesPrimitive<Time> {
  drawings: Drawing[] = [];
  preview: Drawing | null = null;
  selectedId: number | null = null;
  live: { id: number; points: DrawingPoint[] } | null = null;
  placement: Placement | null = null;
  private chart: IChartApi | null = null;
  private series: Series | null = null;
  private requestUpdate: () => void = () => {};
  private readonly views: readonly IPrimitivePaneView[];
  private readonly paneRenderer: DrawingRenderer;
  private barTimesCache: number[] = [];
  private barTimesKey = "";

  constructor() {
    this.paneRenderer = new DrawingRenderer(this);
    this.views = [{ zOrder: () => "top", renderer: () => this.paneRenderer }];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart as IChartApi;
    this.series = param.series as Series;
    this.requestUpdate = param.requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.barTimesCache = [];
    this.barTimesKey = "";
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }

  redraw(): void {
    this.requestUpdate();
  }

  project(point: DrawingPoint): Pixel | null {
    if (!this.chart || !this.series) return null;
    const x = interpolateTimeX(this.barTimes(), point.time, (barTime) => this.timeCoordinate(barTime));
    const y = this.series.priceToCoordinate(point.price);
    if (x == null || y == null) return null;
    return { x, y };
  }

  /** Exact bar-open x, or null when this timestamp is not a bar on the active timeframe. */
  private timeCoordinate(time: number): number | null {
    const coordinate = this.chart?.timeScale().timeToCoordinate(time as UTCTimestamp);
    return coordinate == null ? null : coordinate;
  }

  private barTimes(): number[] {
    const data = this.series?.data();
    if (!data || data.length === 0) {
      this.barTimesCache = [];
      this.barTimesKey = "";
      return this.barTimesCache;
    }
    const first = data[0].time;
    const last = data[data.length - 1].time;
    const key = `${data.length}:${String(first)}:${String(last)}`;
    if (key === this.barTimesKey) return this.barTimesCache;
    const times: number[] = [];
    for (const item of data) {
      if (typeof item.time === "number") times.push(item.time);
    }
    this.barTimesCache = times;
    this.barTimesKey = key;
    return times;
  }

  toPoint(x: number, y: number): DrawingPoint | null {
    if (!this.chart || !this.series) return null;
    const price = this.series.coordinateToPrice(y as never);
    if (price == null) return null;
    const raw = this.chart.timeScale().coordinateToTime(x);
    if (typeof raw === "number") return { time: raw, price };
    const time = timeAtX(this.barTimes(), x, (barTime) => this.timeCoordinate(barTime));
    if (time == null) return null;
    return { time, price };
  }

  priceY(price: number): number | null {
    return this.series?.priceToCoordinate(price) ?? null;
  }

  paneSize(): { width: number; height: number } {
    const pane = this.chart?.panes()[0];
    const element = pane?.getHTMLElement();
    return { width: element?.clientWidth ?? 0, height: pane?.getHeight() ?? 0 };
  }

  visible(): Drawing[] {
    return this.drawings.map((drawing) =>
      this.live && drawing.id === this.live.id ? { ...drawing, points: this.live.points } : drawing,
    );
  }
}

class DrawingRenderer implements IPrimitivePaneRenderer {
  constructor(private readonly primitive: DrawingPrimitive) {}

  draw(target: CanvasRenderingTarget2D): void {
    const list = this.primitive.visible();
    const preview = this.primitive.preview;
    target.useBitmapCoordinateSpace((scope) => {
      const ctx = scope.context;
      const hr = scope.horizontalPixelRatio;
      const vr = scope.verticalPixelRatio;
      const width = scope.mediaSize.width;
      const height = scope.mediaSize.height;
      for (const drawing of list) this.paint(ctx, drawing, hr, vr, width, height, drawing.id === this.primitive.selectedId);
      if (preview) this.paint(ctx, preview, hr, vr, width, height, false);
    });
  }

  private paint(
    ctx: CanvasRenderingContext2D,
    drawing: Drawing,
    hr: number,
    vr: number,
    width: number,
    height: number,
    selected: boolean,
  ): void {
    const pixels = drawing.points.map((point) => this.primitive.project(point));
    ctx.save();
    ctx.strokeStyle = drawing.color;
    ctx.fillStyle = drawing.color;
    ctx.lineWidth = Math.max(1, drawing.lineWidth) * hr;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (drawing.kind === "hline") {
      const yMedia = pixels[0]?.y ?? this.primitive.priceY(drawing.points[0].price);
      if (yMedia != null) {
        const y = yMedia * vr;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width * hr, y);
        ctx.stroke();
      }
    } else if (drawing.kind === "trend" && pixels[0] && pixels[1]) {
      line(ctx, pixels[0], pixels[1], hr, vr);
    } else if (drawing.kind === "ray" && pixels[0] && pixels[1]) {
      const end = rayEnd(pixels[0].x, pixels[0].y, pixels[1].x, pixels[1].y, width, height);
      line(ctx, pixels[0], end, hr, vr);
    } else if (drawing.kind === "rect" && pixels[0] && pixels[1]) {
      const x = Math.min(pixels[0].x, pixels[1].x) * hr;
      const y = Math.min(pixels[0].y, pixels[1].y) * vr;
      const w = Math.abs(pixels[1].x - pixels[0].x) * hr;
      const h = Math.abs(pixels[1].y - pixels[0].y) * vr;
      ctx.globalAlpha = drawing.fillOpacity;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
      ctx.strokeRect(x, y, w, h);
    } else if (drawing.kind === "fib" && pixels[0] && pixels[1] && drawing.points.length === 2) {
      const left = Math.min(pixels[0].x, pixels[1].x);
      const right = Math.max(pixels[0].x, pixels[1].x);
      ctx.font = `${Math.round(11 * hr)}px sans-serif`;
      ctx.textBaseline = "bottom";
      for (const level of FIB_LEVELS) {
        const price = fibPrice(drawing.points[0].price, drawing.points[1].price, level);
        const yMedia = this.primitive.priceY(price);
        if (yMedia == null) continue;
        const y = yMedia * vr;
        ctx.globalAlpha = level === 0 || level === 1 ? 1 : 0.85;
        ctx.beginPath();
        ctx.moveTo(left * hr, y);
        ctx.lineTo(right * hr, y);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillText(level.toString(), right * hr + 4 * hr, y);
      }
    } else if (drawing.kind === "text" && pixels[0]) {
      ctx.font = `${Math.round(13 * hr)}px sans-serif`;
      ctx.textBaseline = "bottom";
      ctx.fillText(drawing.text || "Label", pixels[0].x * hr, pixels[0].y * vr);
    }
    if (selected) {
      for (const pixel of pixels) {
        if (!pixel) continue;
        const size = 5 * hr;
        ctx.fillStyle = "#131722";
        ctx.strokeStyle = drawing.color;
        ctx.lineWidth = hr;
        ctx.fillRect(pixel.x * hr - size, pixel.y * vr - size, size * 2, size * 2);
        ctx.strokeRect(pixel.x * hr - size, pixel.y * vr - size, size * 2, size * 2);
      }
    }
    ctx.restore();
  }
}

function line(ctx: CanvasRenderingContext2D, a: Pixel, b: Pixel, hr: number, vr: number): void {
  ctx.beginPath();
  ctx.moveTo(a.x * hr, a.y * vr);
  ctx.lineTo(b.x * hr, b.y * vr);
  ctx.stroke();
}
