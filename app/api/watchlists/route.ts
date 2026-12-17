import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";
import { cleanWatchlistName, cleanWatchlistSymbols, duplicateWatchlistName, MAX_WATCHLISTS } from "@/lib/watchlists";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const lists = await getStore().listWatchlists();
  return NextResponse.json({ lists });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Expected a JSON body." }, { status: 400 });
  const store = getStore();
  const existing = await store.listWatchlists();
  if (existing.length >= MAX_WATCHLISTS) {
    return NextResponse.json({ error: `You can keep up to ${MAX_WATCHLISTS} watchlists.` }, { status: 400 });
  }

  if (body.copyFrom != null) {
    const sourceId = Number(body.copyFrom);
    const source = existing.find((list) => list.id === sourceId);
    if (!Number.isInteger(sourceId) || !source) return NextResponse.json({ error: "Watchlist not found." }, { status: 404 });
    const name = body.name == null ? duplicateWatchlistName(source.name, existing.map((list) => list.name)) : cleanWatchlistName(body.name);
    if (!name) return NextResponse.json({ error: "Name must be 1–40 characters." }, { status: 400 });
    const created = await store.duplicateWatchlist(sourceId, name);
    if (created === "missing") return NextResponse.json({ error: "Watchlist not found." }, { status: 404 });
    if (created === "full") return NextResponse.json({ error: `You can keep up to ${MAX_WATCHLISTS} watchlists.` }, { status: 400 });
    return NextResponse.json({ list: created, lists: await store.listWatchlists() }, { status: 201 });
  }

  const name = cleanWatchlistName(body.name);
  if (!name) return NextResponse.json({ error: "Name must be 1–40 characters." }, { status: 400 });
  const symbols = body.symbols == null ? [] : cleanWatchlistSymbols(body.symbols);
  if (!symbols) return NextResponse.json({ error: "Unknown symbol." }, { status: 400 });
  const created = await store.createWatchlist(name, symbols);
  if (created === "full") return NextResponse.json({ error: `You can keep up to ${MAX_WATCHLISTS} watchlists.` }, { status: 400 });
  return NextResponse.json({ list: created, lists: await store.listWatchlists() }, { status: 201 });
}
