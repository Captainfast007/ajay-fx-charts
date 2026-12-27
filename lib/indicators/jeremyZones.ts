import type { Candle, JeremyZonePrefs } from "@/lib/types";
import { DEFAULT_JEREMY_ZONES } from "@/lib/types";
import type { OverlayLayer, ZoneShape } from "./customMapping";

const EPS = 1e-7;
const TIE = 1e-9;
const LEG_MID = 0.5;
const WHITE = "#ffffff";

const C_DEM = "rgba(0, 230, 118, 0.25)";
const C_SUP = "rgba(255, 82, 82, 0.25)";
const C_TEST = "rgba(255, 255, 255, 0.08)";
const C_PENDING = "rgba(255, 213, 79, 0.16)";
const C_BASE = "rgba(255, 235, 59, 0.40)";
const C_BRD = "#ffeb3b";

export type JeremyPattern = "RBR" | "DBR" | "RBD" | "DBD";

export type JeremyZone = {
  eBar: number;
  aBar: number;
  lastBase: number;
  legInBar: number;
  firstLegOut: number;
  dem: boolean;
  prox: number;
  dist: number;
  bodyProx: number;
  pat: JeremyPattern;
  gap: boolean;
  fresh: boolean;
  r3: boolean;
  returnedEarly: boolean;
  legMidOk: boolean;
  explosiveBars: number[];
};

export type JeremyZoneResult = {
  zones: JeremyZone[];
  drawn: JeremyZone[];
  barColors: (string | null)[];
  overlay: OverlayLayer | null;
};

type Gap = { lo: number; hi: number; up: boolean };

type LiveZone = JeremyZone & { gaps: Gap[] };

function clampPrefs(prefs: JeremyZonePrefs): JeremyZonePrefs {
  const minBase = Math.max(1, Math.min(8, Math.trunc(prefs.minBase) || 1));
  const maxBase = Math.max(minBase, Math.min(8, Math.trunc(prefs.maxBase) || 8));
  return {
    ...DEFAULT_JEREMY_ZONES,
    ...prefs,
    minBase,
    maxBase,
    baseBodyMax: clampNum(prefs.baseBodyMax, 1, 80, 50),
    legBodyMin: clampNum(prefs.legBodyMin, 50, 95, 70),
    baseMult: clampNum(prefs.baseMult, 0.5, 10, 2),
    maxAvgBaseBars: Math.max(1, Math.min(12, Math.trunc(prefs.maxAvgBaseBars) || 4)),
    departureR: clampNum(prefs.departureR, 0.5, 10, 3),
    nDemand: Math.max(0, Math.min(50, Math.trunc(prefs.nDemand) || 0)),
    nSupply: Math.max(0, Math.min(50, Math.trunc(prefs.nSupply) || 0)),
    proximalType: prefs.proximalType === "wider" ? "wider" : "preferred",
  };
}

function clampNum(value: number, min: number, max: number, fallback: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function rangeOf(c: Candle): number {
  return c.high - c.low;
}

function bodyPct(c: Candle): number {
  const rng = rangeOf(c);
  return rng > 0 ? Math.abs(c.close - c.open) / rng : 0;
}

function dirOf(c: Candle): number {
  return Math.sign(c.close - c.open);
}

function isBase(c: Candle, baseMax: number): boolean {
  return bodyPct(c) <= baseMax + EPS;
}

function bodyHi(c: Candle): number {
  return Math.max(c.open, c.close);
}

function bodyLo(c: Candle): number {
  return Math.min(c.open, c.close);
}

export function zoneLabel(zone: JeremyZone): string {
  const side = zone.dem ? "DEMAND" : "SUPPLY";
  const fresh = zone.fresh ? "FRESH" : "tested";
  const gap = zone.gap ? " • gap" : "";
  const dep = zone.r3 ? " • 3R" : zone.returnedEarly ? " • no 3R" : " • pending 3R";
  return `${side} (${zone.pat})${gap} • ${fresh}${dep}`;
}

function qualifies(zone: JeremyZone, prefs: JeremyZonePrefs): boolean {
  if (prefs.showFreshOnly && !zone.fresh) return false;
  if (prefs.require3R && !zone.r3) return false;
  return true;
}

function nearest(zones: JeremyZone[], close: number, limit: number): JeremyZone[] {
  const ranked = zones
    .map((zone, index) => ({ zone, index, dist: Math.abs(zone.prox - close) }))
    .sort((a, b) => a.dist - b.dist || a.index - b.index);
  if (limit <= 0) return ranked.map((item) => item.zone);
  return ranked.slice(0, limit).map((item) => item.zone);
}

function fillOf(zone: JeremyZone): string {
  if (!zone.fresh) return C_TEST;
  if (!zone.r3) return C_PENDING;
  return zone.dem ? C_DEM : C_SUP;
}

function overlayOf(candles: Candle[], drawn: JeremyZone[]): OverlayLayer | null {
  if (!candles.length || !drawn.length) return null;
  const times = candles.map((c) => c.time);
  const last = candles.length - 1;
  const zones: ZoneShape[] = [];
  for (const zone of drawn) {
    const top = Math.max(zone.prox, zone.dist);
    const bottom = Math.min(zone.prox, zone.dist);
    const baseStart = Math.max(0, zone.legInBar);
    const baseEnd = Math.min(last, zone.firstLegOut);
    zones.push({
      startTime: times[baseStart],
      endTime: times[baseEnd],
      top,
      bottom,
      fillColor: C_BASE,
      extendRight: false,
    });
    zones.push({
      startTime: times[zone.eBar],
      endTime: times[last],
      top,
      bottom,
      fillColor: fillOf(zone),
      borderColor: C_BRD,
      label: zoneLabel(zone),
      extendRight: true,
    });
  }
  return { times, zones, bg: null, fills: [] };
}

function seedDeparture(zone: LiveZone, candles: Candle[], from: number, to: number, need: number): void {
  const height = Math.abs(zone.bodyProx - zone.dist);
  if (!(height > 0)) return;
  for (let i = from; i <= to; i++) {
    const candle = candles[i];
    const excursion = zone.dem ? candle.high - zone.bodyProx : zone.bodyProx - candle.low;
    if (excursion >= need * height - TIE) {
      zone.r3 = true;
      return;
    }
  }
}

/**
 * V8 supply/demand engine adapted to Jeremy Seydler Daily/4H rules.
 * Detection, proximal/distal, first-bar 50% touch, freshness and nearest-N
 * follow OTC Zones V8. Explosive leg-out uses body % plus a base-range
 * comparison (no ATR). 3R departure is measured preferred-proximal to distal.
 */
export function detectJeremyZones(candles: Candle[], rawPrefs: JeremyZonePrefs = DEFAULT_JEREMY_ZONES): JeremyZoneResult {
  const prefs = clampPrefs(rawPrefs);
  const n = candles.length;
  const barColors: (string | null)[] = Array(n).fill(null);
  const live: LiveZone[] = [];
  const baseMax = prefs.baseBodyMax / 100;
  const legMin = prefs.legBodyMin / 100;

  const baseAt = (i: number) => isBase(candles[i], baseMax);
  const pctAt = (i: number) => bodyPct(candles[i]);
  const dirAt = (i: number) => dirOf(candles[i]);

  for (let i = 0; i < n; i++) {
    const candle = candles[i];

    for (let z = live.length - 1; z >= 0; z--) {
      const zone = live[z];
      if (zone.eBar >= i) continue;
      const first = zone.eBar === i - 1;
      const brk = zone.dem ? candle.low < zone.dist : candle.high > zone.dist;
      let tch = zone.dem ? candle.low <= zone.prox : candle.high >= zone.prox;
      if (first) {
        const tb = zone.dem ? candle.low <= zone.bodyProx : candle.high >= zone.bodyProx;
        tch = tb && !zone.legMidOk;
      }
      if (brk) {
        live.splice(z, 1);
        continue;
      }

      const height = Math.abs(zone.bodyProx - zone.dist);
      if (!zone.r3 && height > 0) {
        const excursion = zone.dem ? candle.high - zone.bodyProx : zone.bodyProx - candle.low;
        if (excursion >= prefs.departureR * height - TIE) zone.r3 = true;
      }
      if (tch && zone.fresh) zone.fresh = false;
      if (tch && !zone.r3) zone.returnedEarly = true;

      if (zone.gaps.length) {
        zone.gaps = zone.gaps.filter((gap) => {
          const filled = candle.high >= gap.lo && candle.low <= gap.hi && (gap.up ? candle.close <= gap.hi : candle.close >= gap.lo);
          return !filled;
        });
        zone.gap = zone.gaps.length > 0;
      }
    }

    let Loff = -1;
    if (i >= 1 && baseAt(i - 1) && !baseAt(i) && pctAt(i) + EPS >= legMin && dirAt(i) !== 0) {
      Loff = 0;
    } else if (
      prefs.allowTwoCandle &&
      i >= 2 &&
      !baseAt(i - 1) &&
      pctAt(i - 1) + EPS < legMin &&
      dirAt(i - 1) !== 0 &&
      dirAt(i) === dirAt(i - 1) &&
      !baseAt(i)
    ) {
      Loff = 1;
    }
    if (Loff < 0) continue;

    const lo = Loff + 1;
    let nb = 0;
    for (let k = 0; k <= prefs.maxBase; k++) {
      const idx = i - (lo + k);
      if (idx < 0) break;
      if (baseAt(idx)) nb += 1;
      else break;
    }
    const li = lo + nb;
    if (nb < prefs.minBase || nb > prefs.maxBase || i - li < 0) continue;

    const firstLeg = i - Loff;
    // Average only the base candles nearest the leg-out. Detection and zone
    // bounds still use every base candle in the 1..maxBase run.
    const avgCount = Math.min(nb, prefs.maxAvgBaseBars);
    let avgBase = 0;
    for (let k = 0; k < avgCount; k++) avgBase += rangeOf(candles[i - (lo + k)]);
    avgBase /= avgCount;
    let lHi = candles[i].high;
    let lLo = candles[i].low;
    if (Loff === 1) {
      lHi = Math.max(lHi, candles[i - 1].high);
      lLo = Math.min(lLo, candles[i - 1].low);
    }
    if (prefs.compareBase && (!(avgBase > 0) || lHi - lLo + TIE < prefs.baseMult * avgBase)) continue;

    const dem = dirAt(i - Loff) > 0;
    const lin = dirAt(i - li);
    const rev = dem ? lin < 0 : lin > 0;
    const s0 = rev ? li : lo + nb - 1;
    const wider = prefs.proximalType === "wider";

    let prox = Number.NaN;
    let bodyProx = Number.NaN;
    for (let k = lo; k <= lo + nb - 1; k++) {
      const idx = i - k;
      const bv = dem ? bodyHi(candles[idx]) : bodyLo(candles[idx]);
      const wv = dem ? candles[idx].high : candles[idx].low;
      const pv = wider ? wv : bv;
      prox = Number.isNaN(prox) ? pv : dem ? Math.max(prox, pv) : Math.min(prox, pv);
      bodyProx = Number.isNaN(bodyProx) ? bv : dem ? Math.max(bodyProx, bv) : Math.min(bodyProx, bv);
    }

    let dist = Number.NaN;
    for (let k = 0; k <= s0; k++) {
      const idx = i - k;
      const ev = dem ? candles[idx].low : candles[idx].high;
      dist = Number.isNaN(dist) ? ev : dem ? Math.min(dist, ev) : Math.max(dist, ev);
    }

    const zTop = Math.max(prox, dist);
    const zBot = Math.min(prox, dist);
    const gaps: Gap[] = [];
    for (let kk = lo + nb - 1; kk >= lo; kk--) {
      const idx = i - kk;
      const prev = candles[idx - 1];
      const cur = candles[idx];
      if (!prev) continue;
      const g0 = Math.min(prev.close, cur.open);
      const g1 = Math.max(prev.close, cur.open);
      if (g1 > g0 && g0 >= zBot - TIE && g1 <= zTop + TIE) {
        let filled = false;
        for (let j = kk - 1; j >= 0; j--) {
          const later = candles[i - j];
          if (later.high >= g1 && later.low <= g0) {
            filled = true;
            break;
          }
        }
        if (!filled) gaps.push({ lo: g0, hi: g1, up: cur.open > prev.close });
      }
    }

    const far = dem ? lHi - bodyProx : bodyProx - lLo;
    const legMidOk = far >= LEG_MID * (lHi - lLo) - 1e-12;
    const pat: JeremyPattern = dem ? (rev ? "DBR" : "RBR") : rev ? "RBD" : "DBD";
    const lastBase = i - lo;
    const aBar = i - (lo + nb - 1);
    const explosiveBars = Loff === 1 ? [i - 1, i] : [i];
    const zone: LiveZone = {
      eBar: i,
      aBar,
      lastBase,
      legInBar: i - li,
      firstLegOut: firstLeg,
      dem,
      prox,
      dist,
      bodyProx,
      pat,
      gap: gaps.length > 0,
      fresh: true,
      r3: false,
      returnedEarly: false,
      legMidOk,
      explosiveBars,
      gaps,
    };
    seedDeparture(zone, candles, firstLeg, i, prefs.departureR);
    live.push(zone);
    if (prefs.highlightExplosive) {
      for (const bar of explosiveBars) barColors[bar] = WHITE;
    }
  }

  const zones: JeremyZone[] = live.map(({ gaps: _gaps, ...zone }) => zone);
  const close = n ? candles[n - 1].close : 0;
  const eligible = zones.filter((zone) => qualifies(zone, prefs));
  const drawn = [
    ...nearest(
      eligible.filter((zone) => zone.dem),
      close,
      prefs.nDemand,
    ),
    ...nearest(
      eligible.filter((zone) => !zone.dem),
      close,
      prefs.nSupply,
    ),
  ];

  return {
    zones,
    drawn,
    barColors: prefs.highlightExplosive ? barColors : Array(n).fill(null),
    overlay: overlayOf(candles, drawn),
  };
}

export function jeremyBarColorMap(candles: Candle[], colors: (string | null)[]): Map<number, string> | null {
  let map: Map<number, string> | null = null;
  for (let i = 0; i < candles.length && i < colors.length; i++) {
    const color = colors[i];
    if (!color) continue;
    if (!map) map = new Map();
    map.set(candles[i].time, color);
  }
  return map;
}
