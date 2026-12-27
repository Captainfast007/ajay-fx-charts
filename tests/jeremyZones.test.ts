import { describe, expect, it } from "vitest";
import { detectJeremyZones, zoneLabel } from "@/lib/indicators/jeremyZones";
import { DEFAULT_JEREMY_ZONES, type Candle, type JeremyZonePrefs } from "@/lib/types";

function bar(time: number, open: number, high: number, low: number, close: number): Candle {
  return { time, open, high, low, close, volume: null };
}

function prefs(patch: Partial<JeremyZonePrefs> = {}): JeremyZonePrefs {
  return { ...DEFAULT_JEREMY_ZONES, enabled: true, require3R: false, showFreshOnly: false, ...patch };
}

/** Rally, one base, explosive rally. Distal is the base low; 3R is already done on the leg-out. */
function rbr(): Candle[] {
  return [
    bar(1, 1.0, 1.085, 0.995, 1.08),
    bar(2, 1.08, 1.09, 1.07, 1.082),
    bar(3, 1.082, 1.162, 1.08, 1.16),
  ];
}

describe("Jeremy Seydler supply and demand zones", () => {
  it("detects an RBR demand zone with preferred body proximal and full-wick distal", () => {
    const result = detectJeremyZones(rbr(), prefs({ require3R: true, showFreshOnly: true }));
    expect(result.zones).toHaveLength(1);
    const zone = result.zones[0];
    expect(zone.pat).toBe("RBR");
    expect(zone.dem).toBe(true);
    expect(zone.prox).toBeCloseTo(1.082);
    expect(zone.dist).toBeCloseTo(1.07);
    expect(zone.fresh).toBe(true);
    expect(zone.r3).toBe(true);
    expect(zoneLabel(zone)).toBe("DEMAND (RBR) • FRESH • 3R");
    expect(result.barColors[2]).toBe("#ffffff");
    expect(result.drawn).toHaveLength(1);
    expect(result.overlay?.zones.some((item) => item.extendRight && item.label === "DEMAND (RBR) • FRESH • 3R")).toBe(true);
  });

  it("classifies DBR, RBD and DBD from leg-in versus leg-out", () => {
    const dbr = detectJeremyZones(
      [bar(1, 1.1, 1.105, 1.02, 1.03), bar(2, 1.03, 1.04, 1.02, 1.032), bar(3, 1.032, 1.12, 1.03, 1.11)],
      prefs(),
    );
    expect(dbr.zones[0]?.pat).toBe("DBR");
    expect(dbr.zones[0]?.dist).toBeCloseTo(1.02);

    const rbd = detectJeremyZones(
      [bar(1, 1.0, 1.08, 0.995, 1.07), bar(2, 1.07, 1.08, 1.06, 1.068), bar(3, 1.068, 1.07, 0.98, 0.99)],
      prefs(),
    );
    expect(rbd.zones[0]?.pat).toBe("RBD");
    expect(rbd.zones[0]?.dem).toBe(false);
    expect(rbd.zones[0]?.dist).toBeCloseTo(1.08);

    const dbd = detectJeremyZones(
      [bar(1, 1.1, 1.105, 1.02, 1.03), bar(2, 1.03, 1.04, 1.02, 1.028), bar(3, 1.028, 1.03, 0.94, 0.95)],
      prefs(),
    );
    expect(dbd.zones[0]?.pat).toBe("DBD");
  });

  it("uses the base wick when proximal type is wider", () => {
    const preferred = detectJeremyZones(rbr(), prefs({ proximalType: "preferred" }));
    const wider = detectJeremyZones(rbr(), prefs({ proximalType: "wider" }));
    expect(preferred.zones[0].prox).toBeCloseTo(1.082);
    expect(wider.zones[0].prox).toBeCloseTo(1.09);
  });

  it("rejects a weak body or a leg-out that is not twice the base range", () => {
    const weakBody = [
      bar(1, 1.0, 1.085, 0.995, 1.08),
      bar(2, 1.08, 1.09, 1.07, 1.082),
      bar(3, 1.082, 1.16, 1.05, 1.14),
    ];
    expect(detectJeremyZones(weakBody, prefs()).zones).toHaveLength(0);

    const smallRange = [
      bar(1, 1.0, 1.085, 0.995, 1.08),
      bar(2, 1.08, 1.12, 1.04, 1.082),
      bar(3, 1.082, 1.12, 1.08, 1.118),
    ];
    expect(detectJeremyZones(smallRange, prefs({ compareBase: true, baseMult: 2 })).zones).toHaveLength(0);
    expect(detectJeremyZones(smallRange, prefs({ compareBase: false })).zones).toHaveLength(1);
  });

  it("ignores a 2-candle decisive leg-out unless the toggle is on", () => {
    const candles = [
      bar(1, 1.0, 1.085, 0.995, 1.08),
      bar(2, 1.08, 1.09, 1.07, 1.082),
      bar(3, 1.082, 1.12, 1.08, 1.105),
      bar(4, 1.105, 1.16, 1.10, 1.155),
    ];
    expect(detectJeremyZones(candles, prefs({ allowTwoCandle: false })).zones).toHaveLength(0);
    const two = detectJeremyZones(candles, prefs({ allowTwoCandle: true, compareBase: false }));
    expect(two.zones).toHaveLength(1);
    expect(two.zones[0].eBar).toBe(3);
  });

  it("marks a zone tested on a proximal wick and removes it when the distal breaks", () => {
    const tested = detectJeremyZones(
      [...rbr(), bar(4, 1.15, 1.155, 1.12, 1.14), bar(5, 1.14, 1.145, 1.08, 1.12)],
      prefs({ showFreshOnly: false }),
    );
    expect(tested.zones[0].fresh).toBe(false);
    expect(zoneLabel(tested.zones[0])).toContain("tested");

    const broken = detectJeremyZones(
      [...rbr(), bar(4, 1.15, 1.155, 1.12, 1.14), bar(5, 1.14, 1.145, 1.06, 1.10)],
      prefs(),
    );
    expect(broken.zones).toHaveLength(0);
  });

  it("hides zones that have not departed 3R when the filter is on", () => {
    const pending = [
      bar(1, 1.0, 1.085, 0.995, 1.08),
      bar(2, 1.08, 1.09, 1.07, 1.082),
      bar(3, 1.082, 1.1, 1.08, 1.098),
    ];
    const hidden = detectJeremyZones(pending, prefs({ require3R: true, compareBase: false }));
    expect(hidden.zones[0]?.r3).toBe(false);
    expect(hidden.drawn).toHaveLength(0);

    const shown = detectJeremyZones(pending, prefs({ require3R: false, compareBase: false }));
    expect(shown.drawn).toHaveLength(1);
    expect(zoneLabel(shown.zones[0])).toContain("pending 3R");
  });

  it("keeps only the nearest N demand and supply zones", () => {
    const candles: Candle[] = [];
    let t = 1;
    let px = 1;
    for (let n = 0; n < 4; n++) {
      candles.push(bar(t++, px, px + 0.085, px - 0.005, px + 0.08));
      candles.push(bar(t++, px + 0.08, px + 0.09, px + 0.07, px + 0.082));
      candles.push(bar(t++, px + 0.082, px + 0.162, px + 0.08, px + 0.16));
      px += 0.2;
    }
    const result = detectJeremyZones(candles, prefs({ nDemand: 2, nSupply: 2, require3R: false }));
    expect(result.zones.filter((zone) => zone.dem).length).toBeGreaterThan(2);
    expect(result.drawn.filter((zone) => zone.dem)).toHaveLength(2);
  });

  it("averages every base candle when the base has 4 or fewer bars", () => {
    // Ranges 0.02, 0.04, 0.06 → average 0.04. A 0.079 leg-out fails 2.0×; 0.081 passes.
    const bases = [
      bar(1, 1.0, 1.085, 0.995, 1.08),
      bar(2, 1.08, 1.09, 1.07, 1.082),
      bar(3, 1.082, 1.102, 1.062, 1.084),
      bar(4, 1.084, 1.114, 1.054, 1.086),
    ];
    const fail = detectJeremyZones(
      [...bases, bar(5, 1.086, 1.165, 1.086, 1.163)],
      prefs({ compareBase: true, baseMult: 2, maxAvgBaseBars: 4 }),
    );
    expect(fail.zones).toHaveLength(0);

    const pass = detectJeremyZones(
      [...bases, bar(5, 1.086, 1.167, 1.086, 1.165)],
      prefs({ compareBase: true, baseMult: 2, maxAvgBaseBars: 4 }),
    );
    expect(pass.zones).toHaveLength(1);
    expect(pass.zones[0].dist).toBeCloseTo(1.054);
  });

  it("averages only the last 4 base candles when the base is longer than 4", () => {
    const legIn = bar(1, 1.0, 1.085, 0.995, 1.08);
    const wideOld = [
      bar(2, 1.08, 1.14, 1.02, 1.082),
      bar(3, 1.082, 1.142, 1.022, 1.084),
    ];
    const tightRecent = [
      bar(4, 1.084, 1.094, 1.074, 1.086),
      bar(5, 1.086, 1.096, 1.076, 1.088),
      bar(6, 1.088, 1.098, 1.078, 1.09),
      bar(7, 1.09, 1.1, 1.08, 1.092),
    ];
    // Last-4 average is 0.020, so 2.0× needs 0.040. All-6 average is ~0.053, which would need ~0.107.
    const legOut = bar(8, 1.092, 1.142, 1.092, 1.14);
    const capped = detectJeremyZones([legIn, ...wideOld, ...tightRecent, legOut], prefs({ maxAvgBaseBars: 4 }));
    expect(capped.zones).toHaveLength(1);
    expect(capped.zones[0].dist).toBeCloseTo(1.02);

    const uncapped = detectJeremyZones([legIn, ...wideOld, ...tightRecent, legOut], prefs({ maxAvgBaseBars: 6 }));
    expect(uncapped.zones).toHaveLength(0);

    const tightOld = [
      bar(2, 1.08, 1.09, 1.07, 1.082),
      bar(3, 1.082, 1.092, 1.072, 1.084),
    ];
    const wideRecent = [
      bar(4, 1.084, 1.124, 1.044, 1.086),
      bar(5, 1.086, 1.126, 1.046, 1.088),
      bar(6, 1.088, 1.128, 1.048, 1.09),
      bar(7, 1.09, 1.13, 1.05, 1.092),
    ];
    // Last-4 average is 0.080, so 2.0× needs 0.160. All-6 average is 0.060, which would only need 0.120.
    const midLeg = bar(8, 1.092, 1.222, 1.092, 1.22);
    expect(detectJeremyZones([legIn, ...tightOld, ...wideRecent, midLeg], prefs({ maxAvgBaseBars: 4 })).zones).toHaveLength(0);
    expect(detectJeremyZones([legIn, ...tightOld, ...wideRecent, midLeg], prefs({ maxAvgBaseBars: 6 })).zones).toHaveLength(1);
  });

  it("treats body size up to 50% of range as a base by default", () => {
    expect(DEFAULT_JEREMY_ZONES.baseBodyMax).toBe(50);

    // 45% body is a base at the 50% default, so the following explosive candle can form a zone.
    const asBase = detectJeremyZones(
      [bar(1, 1.0, 1.085, 0.995, 1.08), bar(2, 1.08, 1.09, 1.07, 1.089), bar(3, 1.089, 1.17, 1.088, 1.168)],
      prefs(),
    );
    expect(asBase.zones).toHaveLength(1);

    // The same 45% candle is not a base when the max is still 40%.
    const oldCap = detectJeremyZones(
      [bar(1, 1.0, 1.085, 0.995, 1.08), bar(2, 1.08, 1.09, 1.07, 1.089), bar(3, 1.089, 1.17, 1.088, 1.168)],
      prefs({ baseBodyMax: 40 }),
    );
    expect(oldCap.zones).toHaveLength(0);

    // 55% body is neither a base nor an explosive leg-out.
    const notBase = detectJeremyZones(
      [bar(1, 1.0, 1.085, 0.995, 1.08), bar(2, 1.08, 1.09, 1.07, 1.091), bar(3, 1.091, 1.17, 1.09, 1.168)],
      prefs(),
    );
    expect(notBase.zones).toHaveLength(0);
  });

  it("does not paint white when explosive highlighting is off", () => {
    const result = detectJeremyZones(rbr(), prefs({ highlightExplosive: false }));
    expect(result.barColors.every((color) => color == null)).toBe(true);
  });
});
