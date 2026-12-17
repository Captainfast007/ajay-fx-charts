import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import { classifyCross, evaluateAlerts } from "@/lib/alerts/evaluate";
import { createSqliteStore } from "@/lib/db/sqlite";

describe("alert evaluator", () => {
  it("classifies crosses without caring about a chart timeframe", () => {
    expect(classifyCross(1, 1.2, 1.1, "up")).toBe("up");
    expect(classifyCross(1.2, 1, 1.1, "down")).toBe("down");
    expect(classifyCross(1, 1.2, 1.1, "down")).toBeNull();
    expect(classifyCross(1.2, 1, 1.1, "either")).toBe("down");
    expect(classifyCross(1.1, 1.2, 1.1, "up")).toBeNull();
    expect(classifyCross(1, 1, 1, "either")).toBeNull();
  });

  it("fires a once-alert a single time and an every-alert on each new cross", async () => {
    const store = createSqliteStore(":memory:");
    const once = await store.createAlert({ symbol: "EURUSD", price: 1.1, direction: "up", repeatMode: "once" });
    const every = await store.createAlert({ symbol: "EURUSD", price: 1.1, direction: "down", repeatMode: "every" });

    expect(await evaluateAlerts(store, new Map([["EURUSD", 1.05]]))).toEqual([]);
    expect((await store.listAlerts()).find((a) => a.id === once.id)?.lastPrice).toBe(1.05);

    const first = await evaluateAlerts(store, new Map([["EURUSD", 1.2]]));
    expect(first.map((e) => e.alertId)).toEqual([once.id]);
    expect(first[0]).toMatchObject({ direction: "up", level: 1.1, previousPrice: 1.05, price: 1.2 });
    expect((await store.listAlerts()).find((a) => a.id === once.id)?.enabled).toBe(false);

    expect(await evaluateAlerts(store, new Map([["EURUSD", 1.3]]))).toEqual([]);

    const down = await evaluateAlerts(store, new Map([["EURUSD", 1.0]]));
    expect(down.map((e) => e.alertId)).toEqual([every.id]);
    expect(down[0].direction).toBe("down");
    expect((await store.listAlerts()).find((a) => a.id === every.id)?.enabled).toBe(true);

    expect(await evaluateAlerts(store, new Map([["EURUSD", 0.9]]))).toEqual([]);
    expect(await evaluateAlerts(store, new Map([["EURUSD", 1.4]]))).toEqual([]);
    const again = await evaluateAlerts(store, new Map([["EURUSD", 1.05]]));
    expect(again.map((e) => ({ id: e.alertId, direction: e.direction }))).toEqual([{ id: every.id, direction: "down" }]);

    const history = await store.listEvents(null, 20);
    expect(history).toHaveLength(3);
    expect(history[0].firedAt <= history[1].firedAt).toBe(true);
  });

  it("records one fire when two checkers see the same cross", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ajay-fx-"));
    const file = path.join(dir, "alerts.db");
    const first = createSqliteStore(file);
    const second = createSqliteStore(file);
    await first.createAlert({ symbol: "EURUSD", price: 1.1, direction: "up", repeatMode: "once" });
    await evaluateAlerts(first, new Map([["EURUSD", 1.0]]));
    const crossed = new Map([["EURUSD", 1.2]]);
    const [left, right] = await Promise.all([
      evaluateAlerts(first, crossed),
      evaluateAlerts(second, crossed),
    ]);
    expect(left.length + right.length).toBe(1);
    expect(await first.listEvents(null, 10)).toHaveLength(1);
    expect((await second.listAlerts())[0]?.enabled).toBe(false);
  });

  it("does not move an alert when its symbol has no price", async () => {
    const store = createSqliteStore(":memory:");
    const alert = await store.createAlert({ symbol: "GBPUSD", price: 1.3, direction: "either", repeatMode: "every" });
    await evaluateAlerts(store, new Map([["EURUSD", 1.1]]));
    expect((await store.listAlerts()).find((a) => a.id === alert.id)?.lastPrice).toBeNull();
  });
});
