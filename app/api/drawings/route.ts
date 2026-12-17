import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";
import { parseDrawingBody } from "@/lib/drawings/model";
import { normalizePair } from "@/lib/pairs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const symbol = normalizePair(new URL(request.url).searchParams.get("symbol") || "");
  if (!symbol) return NextResponse.json({ error: "Unknown symbol." }, { status: 400 });
  const drawings = await getStore().listDrawings(symbol);
  return NextResponse.json({ drawings });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const parsed = parseDrawingBody(body);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const drawing = await getStore().createDrawing(parsed);
  return NextResponse.json({ drawing }, { status: 201 });
}

export async function DELETE(request: Request) {
  const symbol = normalizePair(new URL(request.url).searchParams.get("symbol") || "");
  if (!symbol) return NextResponse.json({ error: "Unknown symbol." }, { status: 400 });
  const removed = await getStore().deleteDrawingsForSymbol(symbol);
  return NextResponse.json({ removed });
}
