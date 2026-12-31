import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";
import { parseInterval, formatInterval } from "@/lib/intervals";
import { normalizePair } from "@/lib/pairs";
import {
  DEFAULT_BODY_RANGES,
  DEFAULT_FAVOURITES,
  DEFAULT_INDICATORS,
  DEFAULT_HURST,
  DEFAULT_JEREMY_ZONES,
  type BodyRange,
  type HurstPrefs,
  type IndicatorPrefs,
  type JeremyZonePrefs,
} from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const store = getStore();
  const [favourites, lastSymbol, lastInterval, indicators, webhookUrl] = await Promise.all([
    store.getSetting("favourites"),
    store.getSetting("last_symbol"),
    store.getSetting("last_interval"),
    store.getSetting("indicators"),
    store.getSetting("webhook_url"),
  ]);
  return NextResponse.json({
    favourites: parseFavourites(favourites),
    lastSymbol: (lastSymbol && normalizePair(lastSymbol)) || "EURUSD",
    lastInterval: (lastInterval && parseInterval(lastInterval) && formatInterval(parseInterval(lastInterval)!)) || "1h",
    indicators: parseIndicators(indicators),
    webhookUrl: webhookUrl || "",
  });
}

export async function PUT(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Expected a JSON body." }, { status: 400 });
  const store = getStore();
  if (body.favourites != null) {
    if (!Array.isArray(body.favourites)) return NextResponse.json({ error: "favourites must be a list." }, { status: 400 });
    const next: string[] = [];
    for (const item of body.favourites) {
      const interval = parseInterval(String(item));
      if (!interval) return NextResponse.json({ error: `Bad interval: ${item}` }, { status: 400 });
      const label = formatInterval(interval);
      if (!next.includes(label)) next.push(label);
    }
    await store.setSetting("favourites", JSON.stringify(next));
  }
  if (body.lastSymbol != null) {
    const symbol = normalizePair(String(body.lastSymbol));
    if (!symbol) return NextResponse.json({ error: "Unknown symbol." }, { status: 400 });
    await store.setSetting("last_symbol", symbol);
  }
  if (body.lastInterval != null) {
    const interval = parseInterval(String(body.lastInterval));
    if (!interval) return NextResponse.json({ error: "Bad interval." }, { status: 400 });
    await store.setSetting("last_interval", formatInterval(interval));
  }
  if (body.indicators != null) {
    const prefs = sanitizeIndicators(body.indicators);
    if (!prefs) return NextResponse.json({ error: "Bad indicator settings." }, { status: 400 });
    await store.setSetting("indicators", JSON.stringify(prefs));
  }
  if (body.webhookUrl != null) {
    const webhook = String(body.webhookUrl).trim();
    if (webhook) {
      try {
        const url = new URL(webhook);
        if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("protocol");
      } catch {
        return NextResponse.json({ error: "Webhook must be an http or https URL." }, { status: 400 });
      }
    }
    await store.setSetting("webhook_url", webhook);
  }
  return GET();
}

function parseFavourites(raw: string | null): string[] {
  if (!raw) return DEFAULT_FAVOURITES;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_FAVOURITES;
    const next = parsed.map((item) => parseInterval(String(item))).filter((item) => item != null).map((item) => formatInterval(item));
    return next.length ? next : DEFAULT_FAVOURITES;
  } catch {
    return DEFAULT_FAVOURITES;
  }
}

function parseIndicators(raw: string | null): IndicatorPrefs {
  if (!raw) return DEFAULT_INDICATORS;
  try {
    return sanitizeIndicators(JSON.parse(raw)) ?? DEFAULT_INDICATORS;
  } catch {
    return DEFAULT_INDICATORS;
  }
}

function sanitizeIndicators(value: unknown): IndicatorPrefs | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<IndicatorPrefs>;
  return {
    sma: Boolean(raw.sma),
    ema: Boolean(raw.ema),
    rsi: Boolean(raw.rsi),
    smaLength: clamp(raw.smaLength, 20),
    emaLength: clamp(raw.emaLength, 20),
    rsiLength: clamp(raw.rsiLength, 14),
    body: sanitizeBody(raw.body),
    zones: sanitizeZones(raw.zones),
    hurst: sanitizeHurst(raw.hurst),
  };
}

function sanitizeHurst(value: unknown): HurstPrefs {
  const fallback = DEFAULT_HURST;
  if (!value || typeof value !== "object") return fallback;
  const raw = value as Partial<HurstPrefs>;
  let upper = clampNum(raw.upper, 0.51, 0.9, fallback.upper);
  let lower = clampNum(raw.lower, 0.1, 0.49, fallback.lower);
  if (lower >= upper) {
    lower = fallback.lower;
    upper = fallback.upper;
  }
  return {
    enabled: Boolean(raw.enabled),
    lookback: clampInt(raw.lookback, 50, 1000, fallback.lookback),
    smoothing: clampInt(raw.smoothing, 1, 50, fallback.smoothing),
    upper,
    lower,
    emaCheck: raw.emaCheck !== false,
  };
}

function sanitizeZones(value: unknown): JeremyZonePrefs {
  const fallback = DEFAULT_JEREMY_ZONES;
  if (!value || typeof value !== "object") return fallback;
  const raw = value as Partial<JeremyZonePrefs>;
  const minBase = clampInt(raw.minBase, 1, 8, fallback.minBase);
  const maxBase = Math.max(minBase, clampInt(raw.maxBase, 1, 8, fallback.maxBase));
  return {
    enabled: Boolean(raw.enabled),
    proximalType: raw.proximalType === "wider" ? "wider" : "preferred",
    baseBodyMax: clampNum(raw.baseBodyMax, 1, 80, fallback.baseBodyMax),
    minBase,
    maxBase,
    legBodyMin: clampNum(raw.legBodyMin, 50, 95, fallback.legBodyMin),
    allowTwoCandle: Boolean(raw.allowTwoCandle),
    compareBase: raw.compareBase !== false,
    baseMult: clampNum(raw.baseMult, 0.5, 10, fallback.baseMult),
    maxAvgBaseBars: clampInt(raw.maxAvgBaseBars, 1, 12, fallback.maxAvgBaseBars),
    highlightExplosive: raw.highlightExplosive !== false,
    require3R: raw.require3R !== false,
    departureR: clampNum(raw.departureR, 0.5, 10, fallback.departureR),
    showFreshOnly: raw.showFreshOnly !== false,
    nDemand: clampInt(raw.nDemand, 0, 50, fallback.nDemand),
    nSupply: clampInt(raw.nSupply, 0, 50, fallback.nSupply),
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) return fallback;
  return n;
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) return fallback;
  return n;
}

function sanitizeBody(value: unknown): IndicatorPrefs["body"] {
  const fallback = DEFAULT_INDICATORS.body;
  if (!value || typeof value !== "object") return fallback;
  const raw = value as { enabled?: unknown; ranges?: unknown };
  const ranges = Array.isArray(raw.ranges) ? raw.ranges : [];
  return {
    enabled: Boolean(raw.enabled),
    ranges: [0, 1, 2].map((index) => sanitizeRange(ranges[index], DEFAULT_BODY_RANGES[index])) as IndicatorPrefs["body"]["ranges"],
  };
}

function sanitizeRange(value: unknown, fallback: BodyRange): BodyRange {
  if (!value || typeof value !== "object") return fallback;
  const raw = value as Partial<BodyRange>;
  return {
    min: clampPct(raw.min, fallback.min),
    max: clampPct(raw.max, fallback.max),
    up: hex(raw.up, fallback.up),
    down: hex(raw.down, fallback.down),
  };
}

function clampPct(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 100) return fallback;
  return n;
}

function hex(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function clamp(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 2 || n > 500) return fallback;
  return n;
}
