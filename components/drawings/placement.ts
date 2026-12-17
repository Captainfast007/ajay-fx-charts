import { pointsFor, type DrawingKind, type DrawingPoint } from "@/lib/drawings/model";

export type Placement = {
  kind: DrawingKind;
  anchors: DrawingPoint[];
  moved: boolean;
  origin: DrawingPoint;
};

export function beginPlacement(kind: DrawingKind, point: DrawingPoint, current: Placement | null): Placement {
  if (current && current.kind === kind && current.anchors.length === 1 && pointsFor(kind) === 2) {
    return { kind, anchors: [current.anchors[0], point], moved: false, origin: point };
  }
  return { kind, anchors: [point], moved: false, origin: point };
}

export function movePlacement(placement: Placement, point: DrawingPoint): Placement {
  const moved = placement.moved || Math.abs(point.time - placement.origin.time) > 0 || Math.abs(point.price - placement.origin.price) > 0;
  return { ...placement, moved, origin: placement.origin };
}

/** Returns a finished point list, or null while a two-point tool is still waiting for the second tap. */
export function finishPlacement(placement: Placement, point: DrawingPoint, movedPixels: boolean): DrawingPoint[] | null {
  const needed = pointsFor(placement.kind);
  if (needed === 1) return [placement.anchors[0]];
  if (placement.anchors.length === 1 && !movedPixels) return null;
  if (placement.anchors.length === 1 && movedPixels) return [placement.anchors[0], point];
  return [placement.anchors[0], point];
}
