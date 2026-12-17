import { FIB_LEVELS, fibPrice, type Drawing, type DrawingPoint } from "@/lib/drawings/model";
import type { Candle } from "@/lib/types";

export type Pixel = { x: number; y: number };
export type Hit = { id: number; handle: number | "body" };

export function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  if (len === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / len;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Continue the segment past p2 until it meets the pane edge. */
export function rayEnd(x1: number, y1: number, x2: number, y2: number, width: number, height: number): Pixel {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) return { x: x2, y: y2 };
  let t = Number.POSITIVE_INFINITY;
  if (dx > 0) t = Math.min(t, (width - x1) / dx);
  else if (dx < 0) t = Math.min(t, (0 - x1) / dx);
  if (dy > 0) t = Math.min(t, (height - y1) / dy);
  else if (dy < 0) t = Math.min(t, (0 - y1) / dy);
  if (!Number.isFinite(t) || t < 1) t = 1;
  return { x: x1 + dx * t, y: y1 + dy * t };
}

export function candleAtTime(candles: Candle[], time: number): Candle | null {
  if (candles.length === 0) return null;
  let best = candles[0];
  let bestDist = Math.abs(candles[0].time - time);
  for (let i = 1; i < candles.length; i++) {
    const dist = Math.abs(candles[i].time - time);
    if (dist < bestDist) {
      best = candles[i];
      bestDist = dist;
    }
  }
  return best;
}

/** Snap to the nearest OHLC of the bar under the cursor when it is within `threshold` pixels. */
export function magnetPrice(
  candles: Candle[],
  time: number,
  price: number,
  cursorY: number,
  priceToY: (value: number) => number | null,
  threshold = 12,
): number {
  const candle = candleAtTime(candles, time);
  if (!candle) return price;
  let best = price;
  let bestDist = threshold;
  for (const level of [candle.open, candle.high, candle.low, candle.close]) {
    const y = priceToY(level);
    if (y == null) continue;
    const dist = Math.abs(y - cursorY);
    if (dist <= bestDist) {
      best = level;
      bestDist = dist;
    }
  }
  return best;
}

export function hitTestDrawings(
  drawings: Drawing[],
  project: (point: DrawingPoint) => Pixel | null,
  x: number,
  y: number,
  width: number,
  height: number,
  slop = 8,
): Hit | null {
  for (let index = drawings.length - 1; index >= 0; index--) {
    const drawing = drawings[index];
    const pixels = drawing.points.map(project);
    if (pixels.some((pixel) => pixel == null)) continue;
    const placed = pixels as Pixel[];
    for (let handle = 0; handle < placed.length; handle++) {
      if (Math.hypot(placed[handle].x - x, placed[handle].y - y) <= slop + 2) {
        return { id: drawing.id, handle };
      }
    }
    if (bodyHit(drawing, placed, x, y, width, height, slop)) return { id: drawing.id, handle: "body" };
  }
  return null;
}

function bodyHit(drawing: Drawing, points: Pixel[], x: number, y: number, width: number, height: number, slop: number): boolean {
  if (drawing.kind === "hline" && points[0]) return Math.abs(y - points[0].y) <= slop;
  if ((drawing.kind === "trend" || drawing.kind === "rect") && points.length === 2) {
    if (drawing.kind === "rect") {
      const left = Math.min(points[0].x, points[1].x);
      const right = Math.max(points[0].x, points[1].x);
      const top = Math.min(points[0].y, points[1].y);
      const bottom = Math.max(points[0].y, points[1].y);
      return x >= left - slop && x <= right + slop && y >= top - slop && y <= bottom + slop;
    }
    return distanceToSegment(x, y, points[0].x, points[0].y, points[1].x, points[1].y) <= slop;
  }
  if (drawing.kind === "ray" && points.length === 2) {
    const end = rayEnd(points[0].x, points[0].y, points[1].x, points[1].y, width, height);
    return distanceToSegment(x, y, points[0].x, points[0].y, end.x, end.y) <= slop;
  }
  if (drawing.kind === "fib" && points.length === 2) {
    const left = Math.min(points[0].x, points[1].x);
    const right = Math.max(points[0].x, points[1].x);
    if (x < left - slop || x > right + slop) return false;
    return FIB_LEVELS.some((level) => {
      const price = fibPrice(drawing.points[0].price, drawing.points[1].price, level);
      const pixel = price === drawing.points[0].price ? points[0].y : price === drawing.points[1].price ? points[1].y : null;
      if (pixel == null) {
        const span = drawing.points[1].price - drawing.points[0].price;
        if (span === 0) return Math.abs(y - points[0].y) <= slop;
        const t = (price - drawing.points[0].price) / span;
        const yy = points[0].y + (points[1].y - points[0].y) * t;
        return Math.abs(y - yy) <= slop;
      }
      return Math.abs(y - pixel) <= slop;
    });
  }
  if (drawing.kind === "text" && points[0]) return Math.hypot(points[0].x - x, points[0].y - y) <= slop + 10;
  return false;
}
