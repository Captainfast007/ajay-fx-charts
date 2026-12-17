import { describe, expect, it } from "vitest";
import { createSqliteStore } from "@/lib/db/sqlite";
import { PAIRS, SYMBOLS } from "@/lib/pairs";
import { cleanWatchlistName, cleanWatchlistSymbols, duplicateWatchlistName } from "@/lib/watchlists";

describe("watchlist names and symbols", () => {
  it("trims names and rejects blanks or names over 40 characters", () => {
    expect(cleanWatchlistName("  Gold   &   Indices  ")).toBe("Gold & Indices");
    expect(cleanWatchlistName("")).toBeNull();
    expect(cleanWatchlistName("   ")).toBeNull();
    expect(cleanWatchlistName("x".repeat(41))).toBeNull();
    expect(cleanWatchlistName(12)).toBeNull();
  });

  it("keeps symbol order, drops a repeated symbol, and rejects an unknown one", () => {
    expect(cleanWatchlistSymbols(["eur/usd", "GBPUSD", "EURUSD"])).toEqual(["EURUSD", "GBPUSD"]);
    expect(cleanWatchlistSymbols(["btc/usd", "US100", "xauusd", "ETH-USD", "US2000"])).toEqual([
      "BTCUSD",
      "US100",
      "XAUUSD",
      "ETHUSD",
      "US2000",
    ]);
    expect(cleanWatchlistSymbols([])).toEqual([]);
    expect(cleanWatchlistSymbols(["EURUSD", "AAPL"])).toBeNull();
    expect(cleanWatchlistSymbols("EURUSD")).toBeNull();
  });

  it("picks a unique copy name", () => {
    expect(duplicateWatchlistName("Majors", ["Majors"])).toBe("Majors copy");
    expect(duplicateWatchlistName("Majors", ["Majors", "Majors copy"])).toBe("Majors copy 2");
    expect(duplicateWatchlistName("Majors copy", ["Majors copy"])).toBe("Majors copy 2");
  });
});

describe("watchlist store", () => {
  it("seeds the old pair list once, then keeps each list's own symbols", async () => {
    const store = createSqliteStore(":memory:");
    const seeded = await store.listWatchlists();
    expect(seeded).toHaveLength(1);
    expect(seeded[0]?.name).toBe("Watchlist");
    expect(seeded[0]?.symbols).toEqual([...SYMBOLS]);
    expect(SYMBOLS.slice(0, PAIRS.length)).toEqual([...PAIRS]);

    await store.setWatchlistSymbols(seeded[0]!.id, []);
    const afterClear = await store.listWatchlists();
    expect(afterClear).toHaveLength(1);
    expect(afterClear[0]?.symbols).toEqual([]);

    const majors = await store.createWatchlist("Majors", ["EURUSD", "GBPUSD"]);
    expect(majors).not.toBe("full");
    if (majors === "full") return;
    const crosses = await store.createWatchlist("Crosses", ["EURUSD", "EURGBP"]);
    expect(crosses).not.toBe("full");
    if (crosses === "full") return;

    const lists = await store.listWatchlists();
    expect(lists.map((list) => list.name)).toEqual(["Watchlist", "Majors", "Crosses"]);
    expect(lists[0]?.symbols).toEqual([]);
    expect(lists[1]?.symbols).toEqual(["EURUSD", "GBPUSD"]);
    expect(lists[2]?.symbols).toEqual(["EURUSD", "EURGBP"]);

    await store.setWatchlistSymbols(majors.id, ["GBPUSD"]);
    const next = await store.listWatchlists();
    expect(next.find((list) => list.id === majors.id)?.symbols).toEqual(["GBPUSD"]);
    expect(next.find((list) => list.id === crosses.id)?.symbols).toEqual(["EURUSD", "EURGBP"]);

    const copy = await store.duplicateWatchlist(crosses.id, "Crosses copy");
    expect(copy).toMatchObject({ name: "Crosses copy", symbols: ["EURUSD", "EURGBP"] });

    expect(await store.deleteWatchlist(majors.id)).toBe("ok");
    expect(await store.renameWatchlist(crosses.id, "FX crosses")).toMatchObject({ name: "FX crosses" });

    let current = await store.listWatchlists();
    expect(current.map((list) => list.name)).toEqual(["Watchlist", "FX crosses", "Crosses copy"]);
    expect(await store.deleteWatchlist(999)).toBe("missing");
    while (current.length > 1) {
      expect(await store.deleteWatchlist(current.at(-1)!.id)).toBe("ok");
      current = await store.listWatchlists();
    }
    const last = current;
    expect(last).toHaveLength(1);
    expect(await store.deleteWatchlist(last[0]!.id)).toBe("last");
    expect(await store.listWatchlists()).toHaveLength(1);
    expect(await store.deleteWatchlist(999)).toBe("last");
  });
});
