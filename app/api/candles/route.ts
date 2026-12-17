import { NextResponse } from "next/server";
import {
  candleCacheControl,
  candleCacheTtlMs,
  candleHttpKey,
  readCandleHttpCache,
  writeCandleHttpCache,
} from "@/lib/candleHttpCache";
import { getStore } from "@/lib/db";
import { loadChartPage } from "@/lib/historyService";
import { formatInterval, parseInterval } from "@/lib/intervals";
import { normalizePair } from "@/lib/pairs";
import { getProvider } from "@/lib/providers";
import { ProviderError } from "@/lib/providers/types";
import type { Candle } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const symbol = normalizePair(url.searchParams.get("symbol") || "");
  if (!symbol) return NextResponse.json({ error: "Unknown symbol." }, { status: 400 });
  const interval = parseInterval(url.searchParams.get("interval") || "");
  if (!interval) {
    return NextResponse.json({ error: "Interval must look like 15m, 4h, 2D, or 1W." }, { status: 400 });
  }
  const before = parseBefore(url.searchParams.get("before") ?? url.searchParams.get("end"));
  if (before === "invalid") {
    return NextResponse.json({ error: "before/end must be a unix timestamp or ISO time." }, { status: 400 });
  }
  const after = parseBefore(url.searchParams.get("after"));
  if (after === "invalid") {
    return NextResponse.json({ error: "after must be a unix timestamp or ISO time." }, { status: 400 });
  }
  const limitRaw = url.searchParams.get("limit");
  const limit = limitRaw ? Number(limitRaw) : undefined;
  const label = formatInterval(interval);
  const key = candleHttpKey(symbol, label, before, limit != null && Number.isFinite(limit) ? limit : undefined);
  const headers = { "Cache-Control": candleCacheControl(before) };
  const cached = readCandleHttpCache<Awaited<ReturnType<typeof loadChartPage>>>(key);
  if (cached) return NextResponse.json(sliceAfter(cached, after), { headers });
  try {
    const page = await loadChartPage({
      store: getStore(),
      provider: getProvider(),
      symbol,
      interval,
      before,
      limit: limit != null && Number.isFinite(limit) ? limit : undefined,
    });
    writeCandleHttpCache(key, page, candleCacheTtlMs(before));
    return NextResponse.json(sliceAfter(page, after), { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Candle fetch failed.";
    const status = error instanceof ProviderError && error.code === "config" ? 400 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}

function sliceAfter<T extends { candles: Candle[] }>(page: T, after: number | undefined): T {
  if (after == null) return page;
  return { ...page, candles: page.candles.filter((candle) => candle.time >= after) };
}

function parseBefore(value: string | null): number | undefined | "invalid" {
  if (!value) return undefined;
  if (/^\d+$/.test(value)) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "invalid";
    return n > 10_000_000_000 ? Math.floor(n / 1000) : n;
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return "invalid";
  return Math.floor(parsed / 1000);
}
