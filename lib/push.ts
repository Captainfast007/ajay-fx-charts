import type { Store } from "@/lib/db/types";
import { formatIst } from "@/lib/format";
import { formatPrice } from "@/lib/pairs";
import type { AlertEvent } from "@/lib/types";

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  symbol: string;
};

export type PushDelivery = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  payload: string;
};

export type PushSender = (delivery: PushDelivery) => Promise<void>;

export type PushResult = { sent: number; removed: number; skipped: boolean };

export function vapidConfig(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || "";
  const subject = process.env.VAPID_SUBJECT?.trim() || "";
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

/** "EURUSD crossed above 1.08500" plus the print and IST time. Tapping opens that pair. */
export function pushMessage(event: AlertEvent): PushPayload {
  const way = event.direction === "down" ? "below" : "above";
  const firedSec = Math.floor(Date.parse(event.firedAt) / 1000);
  return {
    title: `${event.symbol} crossed ${way} ${formatPrice(event.symbol, event.level)}`,
    body: `${formatPrice(event.symbol, event.price)} · ${formatIst(firedSec)}`,
    url: `/?symbol=${event.symbol}`,
    symbol: event.symbol,
  };
}

/**
 * Send one Web Push per device per fired alert.
 * Pass `send` in tests. Without VAPID keys the call is a no-op.
 * Subscriptions that answer 404 or 410 are deleted.
 */
export async function dispatchAlertPushes(
  store: Store,
  events: AlertEvent[],
  options?: { send?: PushSender },
): Promise<PushResult> {
  if (events.length === 0) return { sent: 0, removed: 0, skipped: false };
  const configured = options?.send ? true : vapidConfig() != null;
  if (!configured) return { sent: 0, removed: 0, skipped: true };
  const send = options?.send ?? webPushSend;
  let devices = await store.listPushDevices();
  let sent = 0;
  let removed = 0;
  for (const event of events) {
    const payload = JSON.stringify(pushMessage(event));
    const stillActive = [];
    for (const device of devices) {
      try {
        await send({
          endpoint: device.endpoint,
          keys: { p256dh: device.p256dh, auth: device.auth },
          payload,
        });
        sent += 1;
        stillActive.push(device);
      } catch (error) {
        const status = statusCode(error);
        if (status === 404 || status === 410) {
          await store.deletePushDeviceByEndpoint(device.endpoint);
          removed += 1;
        } else {
          stillActive.push(device);
        }
      }
    }
    devices = stillActive;
  }
  return { sent, removed, skipped: false };
}

export async function sendTestPush(store: Store, options?: { send?: PushSender }): Promise<PushResult> {
  const configured = options?.send ? true : vapidConfig() != null;
  if (!configured) return { sent: 0, removed: 0, skipped: true };
  const send = options?.send ?? webPushSend;
  const devices = await store.listPushDevices();
  const payload = JSON.stringify({
    title: "Ajay FX test",
    body: `Phone notifications are on · ${formatIst(Math.floor(Date.now() / 1000))}`,
    url: "/",
    symbol: "",
  } satisfies PushPayload);
  let sent = 0;
  let removed = 0;
  for (const device of devices) {
    try {
      await send({
        endpoint: device.endpoint,
        keys: { p256dh: device.p256dh, auth: device.auth },
        payload,
      });
      sent += 1;
    } catch (error) {
      const status = statusCode(error);
      if (status === 404 || status === 410) {
        await store.deletePushDeviceByEndpoint(device.endpoint);
        removed += 1;
      }
    }
  }
  return { sent, removed, skipped: false };
}

async function webPushSend(delivery: PushDelivery): Promise<void> {
  const config = vapidConfig();
  if (!config) throw new Error("VAPID is not configured");
  const webpush = await import("web-push");
  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
  await webpush.sendNotification(
    { endpoint: delivery.endpoint, keys: delivery.keys },
    delivery.payload,
  );
}

function statusCode(error: unknown): number | null {
  if (!error || typeof error !== "object" || !("statusCode" in error)) return null;
  const code = Number((error as { statusCode: unknown }).statusCode);
  return Number.isFinite(code) ? code : null;
}
