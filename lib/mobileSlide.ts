/** Vertical slide / scrub helpers for the mobile chart symbol and timeframe pills. */

export const SLIDE_STEP_PX = 32;
export const SLIDE_FLICK_PX = 22;
export const SLIDE_SUPPRESS_PX = 10;

export function wrapIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  return ((index % length) + length) % length;
}

/**
 * Steps implied by a vertical drag.
 * Finger moving up (negative dy) advances to the next item; moving down goes to the previous item.
 */
export function stepsFromDrag(dy: number, stepPx = SLIDE_STEP_PX): number {
  if (!Number.isFinite(dy) || stepPx <= 0) return 0;
  const steps = Math.trunc(Math.abs(dy) / stepPx);
  if (steps === 0) return 0;
  return dy < 0 ? steps : -steps;
}

export function indexAfterDrag(startIndex: number, dy: number, length: number, stepPx = SLIDE_STEP_PX): number {
  return wrapIndex(startIndex + stepsFromDrag(dy, stepPx), length);
}

/** On release, a short vertical flick that never crossed a scrub step still moves by one item. */
export function releaseIndex(startIndex: number, dy: number, length: number, stepped: boolean): number {
  if (stepped) return indexAfterDrag(startIndex, dy, length);
  if (Math.abs(dy) >= SLIDE_FLICK_PX) {
    return wrapIndex(startIndex + (dy < 0 ? 1 : -1), length);
  }
  return wrapIndex(startIndex, length);
}

export function shouldSuppressTap(dy: number, stepped: boolean): boolean {
  return stepped || Math.abs(dy) >= SLIDE_SUPPRESS_PX;
}

export function reelNeighbors(items: readonly string[], index: number): { prev: string; current: string; next: string } {
  if (items.length === 0) return { prev: "", current: "", next: "" };
  const i = wrapIndex(index, items.length);
  return {
    prev: items[wrapIndex(i - 1, items.length)] ?? "",
    current: items[i] ?? "",
    next: items[wrapIndex(i + 1, items.length)] ?? "",
  };
}

const TF_MINUTES: Record<string, number> = { m: 1, h: 60, D: 1440, W: 10080, M: 43200 };

export function timeframeMinutes(label: string): number {
  const match = label.trim().match(/^(\d+)\s*([mhdwM])$/i);
  if (!match) return Number.POSITIVE_INFINITY;
  const count = Number(match[1]);
  const unit = match[2] === "M" ? "M" : match[2].toLowerCase() === "d" ? "D" : match[2].toLowerCase() === "w" ? "W" : match[2].toLowerCase();
  const scale = TF_MINUTES[unit] ?? Number.POSITIVE_INFINITY;
  return count * scale;
}

/** Logical ascending timeframe order, de-duplicated. */
export function orderTimeframes(labels: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const label of labels) {
    const key = label.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out.sort((a, b) => timeframeMinutes(a) - timeframeMinutes(b) || a.localeCompare(b));
}
