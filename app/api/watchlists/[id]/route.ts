import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";
import { cleanWatchlistName, cleanWatchlistSymbols } from "@/lib/watchlists";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Bad id." }, { status: 400 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Expected a JSON body." }, { status: 400 });
  if (body.name == null && body.symbols == null) return NextResponse.json({ error: "Nothing to update." }, { status: 400 });

  const store = getStore();
  if (body.name != null) {
    const name = cleanWatchlistName(body.name);
    if (!name) return NextResponse.json({ error: "Name must be 1–40 characters." }, { status: 400 });
    const renamed = await store.renameWatchlist(id, name);
    if (!renamed) return NextResponse.json({ error: "Watchlist not found." }, { status: 404 });
  }
  if (body.symbols != null) {
    const symbols = cleanWatchlistSymbols(body.symbols);
    if (!symbols) return NextResponse.json({ error: "Unknown symbol." }, { status: 400 });
    const updated = await store.setWatchlistSymbols(id, symbols);
    if (!updated) return NextResponse.json({ error: "Watchlist not found." }, { status: 404 });
  }
  const lists = await store.listWatchlists();
  return NextResponse.json({ list: lists.find((item) => item.id === id) ?? null, lists });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Bad id." }, { status: 400 });
  const result = await getStore().deleteWatchlist(id);
  if (result === "last") return NextResponse.json({ error: "Keep at least one watchlist." }, { status: 400 });
  if (result === "missing") return NextResponse.json({ error: "Watchlist not found." }, { status: 404 });
  return NextResponse.json({ lists: await getStore().listWatchlists() });
}
