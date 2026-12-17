import { normalizePair } from "@/lib/pairs";
import type { Direction, RepeatMode } from "@/lib/types";

export function parseAlertBody(body: Record<string, unknown> | null):
  | { symbol: string; price: number; direction: Direction; repeatMode: RepeatMode }
  | { error: string } {
  if (!body) return { error: "Expected a JSON body." };
  const symbol = normalizePair(String(body.symbol || ""));
  if (!symbol) return { error: "Unknown symbol." };
  const price = Number(body.price);
  if (!(price > 0) || !Number.isFinite(price)) return { error: "Price must be a positive number." };
  const direction = String(body.direction || "");
  if (direction !== "up" && direction !== "down" && direction !== "either") {
    return { error: "Direction must be up, down, or either." };
  }
  const repeatMode = String(body.repeatMode || body.repeat || "");
  if (repeatMode !== "once" && repeatMode !== "every") {
    return { error: "Repeat must be once or every." };
  }
  return { symbol, price, direction, repeatMode };
}
