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

/**
 * X position of a drawing anchor on a bar series.
 *
 * `timeToCoordinate` only resolves timestamps that are exact bar opens. A 15m
 * anchor viewed on 4H (or the reverse) falls between bars and would otherwise
 * come back null, which drops the whole drawing. This maps that timestamp onto
 * the bracketing bars and interpolates their x coordinates. Times outside the
 * loaded series are extrapolated from the edge spacing so a line that starts
 * off-screen still meets the pane.
 *
 * `times` must be ascending bar-open timestamps. `coordinateAt` returns the x
 * of an exact bar open, or null when that bar is not on the scale.
 */
export function interpolateTimeX(
  times: readonly number[],
  time: number,
  coordinateAt: (barTime: number) => number | null,
): number | null {
  if (!Number.isFinite(time) || times.length === 0) return null;
  const exact = coordinateAt(time);
  if (exact != null) return exact;
  if (times.length === 1) return coordinateAt(times[0]);

  let left = 0;
  let right = times.length - 1;
  if (time < times[0]) {
    right = 1;
  } else if (time > times[right]) {
    left = right - 1;
  } else {
    while (left + 1 < right) {
      const mid = (left + right) >> 1;
      if (times[mid] <= time) left = mid;
      else right = mid;
    }
  }

  const start = times[left];
  const end = times[right];
  const x0 = coordinateAt(start);
  const x1 = coordinateAt(end);
  if (x0 == null || x1 == null) return x0 ?? x1;
  const span = end - start;
  if (!(span > 0)) return x0;
  return x0 + ((time - start) / span) * (x1 - x0);
}

/**
 * Inverse of {@link interpolateTimeX}. Maps an x pixel back to a timestamp,
 * including the whitespace past the last bar where the chart has no exact time.
 * `coordinateAt` returns the x of an exact bar open.
 */
export function timeAtX(
  times: readonly number[],
  x: number,
  coordinateAt: (barTime: number) => number | null,
): number | null {
  if (!Number.isFinite(x) || times.length === 0) return null;
  if (times.length === 1) return times[0];
  const xAt = (index: number) => coordinateAt(times[index]);
  const firstX = xAt(0);
  const last = times.length - 1;
  const lastX = xAt(last);
  if (firstX == null || lastX == null) return null;

  if (x <= firstX) {
    const nextX = xAt(1);
    if (nextX == null || nextX === firstX) return times[0];
    return times[0] + ((x - firstX) / (nextX - firstX)) * (times[1] - times[0]);
  }
  if (x >= lastX) {
    const prevX = xAt(last - 1);
    if (prevX == null || lastX === prevX) return times[last];
    return times[last - 1] + ((x - prevX) / (lastX - prevX)) * (times[last] - times[last - 1]);
  }

  let left = 0;
  let right = last;
  while (left + 1 < right) {
    const mid = (left + right) >> 1;
    const midX = xAt(mid);
    if (midX == null) return null;
    if (midX <= x) left = mid;
    else right = mid;
  }
  const leftX = xAt(left);
  const rightX = xAt(right);
  if (leftX == null || rightX == null || rightX === leftX) return times[left];
  return times[left] + ((x - leftX) / (rightX - leftX)) * (times[right] - times[left]);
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
    // Level labels are drawn just to the right of the fib, and they are part of the hit target.
    if (x < left - slop || x > right + slop + 48) return false;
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
  if (drawing.kind === "text" && points[0]) {
    const label = drawing.text || "Label";
    const width = Math.max(28, label.length * 7.4);
    const top = points[0].y - 16;
    return x >= points[0].x - slop && x <= points[0].x + width + slop && y >= top - slop && y <= points[0].y + slop;
  }
  return false;
}

/**
 * Alert labels are drawn as flags on the price scale, and the line itself
 * crosses the pane. `slop` is the line thickness; `flagSlop` is the taller
 * axis label, used only when `x` is over the price scale.
 */
export function hitsAlertLine(
  x: number,
  y: number,
  lineY: number,
  paneWidth: number,
  axisWidth: number,
  slop: number,
  flagSlop = slop,
): boolean {
  const onFlag = axisWidth > 0 && x >= paneWidth - 4 && x <= paneWidth + axisWidth + slop;
  const limit = onFlag ? Math.max(slop, flagSlop) : slop;
  if (Math.abs(lineY - y) > limit) return false;
  return x >= -limit && x <= paneWidth + axisWidth + limit;
}

export function nearestAlertLine(
  lines: readonly { id: number; y: number }[],
  x: number,
  y: number,
  paneWidth: number,
  axisWidth: number,
  slop: number,
  flagSlop = slop,
): number | null {
  let best: number | null = null;
  let bestDist = Infinity;
  for (const line of lines) {
    if (!hitsAlertLine(x, y, line.y, paneWidth, axisWidth, slop, flagSlop)) continue;
    const dist = Math.abs(line.y - y);
    if (dist < bestDist) {
      best = line.id;
      bestDist = dist;
    }
  }
  return best;
}
