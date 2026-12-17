import type { Store } from "@/lib/db/types";
import type { AlertEvent, Direction } from "@/lib/types";

/**
 * Price-cross test. The first observation only arms the alert.
 * "Every" fires again only after the price has crossed back and crossed again,
 * because the last seen price is stored on the alert itself — not on a chart timeframe.
 */
export function classifyCross(
  previous: number,
  current: number,
  level: number,
  direction: Direction,
): "up" | "down" | null {
  const up = previous < level && current >= level;
  const down = previous > level && current <= level;
  if (direction === "up") return up ? "up" : null;
  if (direction === "down") return down ? "down" : null;
  if (up) return "up";
  if (down) return "down";
  return null;
}

export async function evaluateAlerts(store: Store, prices: Map<string, number>): Promise<AlertEvent[]> {
  const alerts = await store.listEnabledAlerts();
  const fired: AlertEvent[] = [];
  for (const alert of alerts) {
    const price = prices.get(alert.symbol);
    if (price == null || !Number.isFinite(price)) continue;
    const event = await store.commitTick(alert.id, price, classifyCross);
    if (event) fired.push(event);
  }
  return fired;
}

export async function dispatchWebhooks(store: Store, events: AlertEvent[], webhookUrl: string | null): Promise<void> {
  for (const event of events) {
    if (!webhookUrl) {
      await store.setEventWebhook(event.id, "skipped");
      continue;
    }
    try {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: event.id,
          alertId: event.alertId,
          symbol: event.symbol,
          direction: event.direction,
          level: event.level,
          price: event.price,
          previousPrice: event.previousPrice,
          firedAt: event.firedAt,
        }),
        signal: AbortSignal.timeout(5_000),
        redirect: "manual",
      });
      await store.setEventWebhook(event.id, response.ok ? `ok ${response.status}` : `error ${response.status}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "failed";
      await store.setEventWebhook(event.id, `error ${message}`.slice(0, 180));
    }
  }
}
