import { NextResponse } from "next/server";
import { SYMBOLS, normalizePair } from "@/lib/pairs";
import { getProvider } from "@/lib/providers";
import { ProviderError } from "@/lib/providers/types";
import { getQuotes } from "@/lib/quotes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const focus = normalizePair(url.searchParams.get("focus") || "");
  const requested = url.searchParams.get("symbols");
  const symbols = requested
    ? requested.split(",").map((s) => normalizePair(s)).filter((s): s is NonNullable<typeof s> => Boolean(s))
    : [...SYMBOLS];
  const ordered = focus ? [focus, ...symbols.filter((s) => s !== focus)] : symbols;
  try {
    const result = await getQuotes(ordered);
    return NextResponse.json({ provider: getProvider().id, ...result });
  } catch (error) {
    const message = error instanceof ProviderError ? error.message : "Quote fetch failed.";
    return NextResponse.json({ error: message, quotes: [] }, { status: 502 });
  }
}
