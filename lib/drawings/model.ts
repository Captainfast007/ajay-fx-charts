import { normalizePair } from "@/lib/pairs";

export const DRAWING_KINDS = ["hline", "trend", "ray", "rect", "fib", "text"] as const;
export type DrawingKind = (typeof DRAWING_KINDS)[number];

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;

export type DrawingPoint = { time: number; price: number };

export type Drawing = {
  id: number;
  symbol: string;
  kind: DrawingKind;
  points: DrawingPoint[];
  color: string;
  lineWidth: number;
  fillOpacity: number;
  text: string;
};

export type DrawingInput = Omit<Drawing, "id">;

export function pointsFor(kind: DrawingKind): number {
  return kind === "hline" || kind === "text" ? 1 : 2;
}

export function fibPrice(start: number, end: number, level: number): number {
  return start + (end - start) * level;
}

export function isDrawingKind(value: string): value is DrawingKind {
  return (DRAWING_KINDS as readonly string[]).includes(value);
}

export function parseDrawingBody(body: Record<string, unknown> | null, fallbackSymbol?: string): DrawingInput | { error: string } {
  if (!body) return { error: "Expected a JSON body." };
  const symbol = normalizePair(String(body.symbol || fallbackSymbol || ""));
  if (!symbol) return { error: "Unknown symbol." };
  const kind = String(body.kind || "");
  if (!isDrawingKind(kind)) return { error: "Unknown drawing tool." };
  const points = parsePoints(body.points);
  if ("error" in points) return points;
  if (points.length !== pointsFor(kind)) return { error: `${kind} needs ${pointsFor(kind)} point${pointsFor(kind) === 1 ? "" : "s"}.` };
  const color = String(body.color || "#e2b657");
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) return { error: "Colour must be a #rrggbb hex." };
  const lineWidth = Number(body.lineWidth ?? 2);
  if (!Number.isInteger(lineWidth) || lineWidth < 1 || lineWidth > 6) return { error: "Line width must be from 1 to 6." };
  const fillOpacity = Number(body.fillOpacity ?? 0.16);
  if (!Number.isFinite(fillOpacity) || fillOpacity < 0 || fillOpacity > 1) return { error: "Fill opacity must be from 0 to 1." };
  const text = String(body.text ?? "").slice(0, 80);
  return { symbol, kind, points, color, lineWidth, fillOpacity, text };
}

function parsePoints(value: unknown): DrawingPoint[] | { error: string } {
  if (!Array.isArray(value)) return { error: "Points must be a list of time and price." };
  const points: DrawingPoint[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return { error: "Points must be a list of time and price." };
    const time = Number((item as { time?: unknown }).time);
    const price = Number((item as { price?: unknown }).price);
    if (!Number.isFinite(time) || !Number.isFinite(price)) return { error: "Each point needs a time and a price." };
    points.push({ time, price });
  }
  return points;
}
