import { describe, expect, it } from "vitest";
import { createSqliteStore } from "@/lib/db/sqlite";
import { dispatchAlertPushes, pushMessage, sendTestPush, type PushSender } from "@/lib/push";
import type { AlertEvent } from "@/lib/types";

function event(partial: Partial<AlertEvent> = {}): AlertEvent {
  return {
    id: 1,
    alertId: 4,
    symbol: "EURUSD",
    direction: "up",
    level: 1.085,
    price: 1.0852,
    previousPrice: 1.084,
    firedAt: "2026-12-14T08:00:00.000Z",
    webhookStatus: null,
    ...partial,
  };
}

function device(endpoint: string) {
  return {
    endpoint,
    p256dh: "p256",
    auth: "auth",
    userAgent: "Test",
  };
}

describe("web push dispatch", () => {
  it("names the cross, the price, and the pair to open", () => {
    const message = pushMessage(event());
    expect(message.title).toBe("EURUSD crossed above 1.08500");
    expect(message.body).toContain("1.08520");
    expect(message.body).toContain("IST");
    expect(message.url).toBe("/?symbol=EURUSD");
    expect(pushMessage(event({ direction: "down", symbol: "USDJPY", level: 150.2 })).title).toBe(
      "USDJPY crossed below 150.200",
    );
  });

  it("sends to every device and drops subscriptions that are gone", async () => {
    const store = createSqliteStore(":memory:");
    await store.savePushDevice(device("https://push.example/a"));
    await store.savePushDevice(device("https://push.example/gone"));
    await store.savePushDevice(device("https://push.example/b"));
    const sent: string[] = [];
    const send: PushSender = async (delivery) => {
      sent.push(delivery.endpoint);
      if (delivery.endpoint.endsWith("/gone")) {
        const error = new Error("gone") as Error & { statusCode: number };
        error.statusCode = 410;
        throw error;
      }
    };
    const first = await dispatchAlertPushes(store, [event(), event({ id: 2, symbol: "GBPUSD", direction: "down" })], { send });
    expect(first.sent).toBe(2 + 2);
    expect(first.removed).toBe(1);
    expect(sent.filter((endpoint) => endpoint.endsWith("/gone"))).toHaveLength(1);
    expect((await store.listPushDevices()).map((item) => item.endpoint)).toEqual([
      "https://push.example/a",
      "https://push.example/b",
    ]);

    const failed = new Error("upstream") as Error & { statusCode: number };
    failed.statusCode = 500;
    const again = await dispatchAlertPushes(store, [event()], {
      send: async () => {
        throw failed;
      },
    });
    expect(again.removed).toBe(0);
    expect(await store.listPushDevices()).toHaveLength(2);
  });

  it("skips sending when VAPID is unset and still removes a dead device on a test send", async () => {
    const previous = {
      publicKey: process.env.VAPID_PUBLIC_KEY,
      privateKey: process.env.VAPID_PRIVATE_KEY,
      subject: process.env.VAPID_SUBJECT,
    };
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    delete process.env.VAPID_SUBJECT;
    const store = createSqliteStore(":memory:");
    await store.savePushDevice(device("https://push.example/a"));
    const skipped = await dispatchAlertPushes(store, [event()]);
    expect(skipped).toEqual({ sent: 0, removed: 0, skipped: true });
    expect(await store.listPushDevices()).toHaveLength(1);

    const gone = new Error("missing") as Error & { statusCode: number };
    gone.statusCode = 404;
    const tested = await sendTestPush(store, {
      send: async () => {
        throw gone;
      },
    });
    expect(tested.removed).toBe(1);
    expect(await store.listPushDevices()).toHaveLength(0);
    process.env.VAPID_PUBLIC_KEY = previous.publicKey;
    process.env.VAPID_PRIVATE_KEY = previous.privateKey;
    process.env.VAPID_SUBJECT = previous.subject;
  });
});
