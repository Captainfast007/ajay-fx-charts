import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";
import { parseDrawingBody, type DrawingPoint } from "@/lib/drawings/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = Number((await context.params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Bad id." }, { status: 400 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Expected a JSON body." }, { status: 400 });
  const patch: { points?: DrawingPoint[]; color?: string; lineWidth?: number; fillOpacity?: number; text?: string } = {};
  if (body.points != null) {
    const parsed = parseDrawingBody({
      symbol: "EURUSD",
      kind: "trend",
      points: body.points,
      color: "#e2b657",
      lineWidth: 2,
      fillOpacity: 0.16,
    });
    if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
    patch.points = parsed.points;
  }
  if (body.color != null) {
    const color = String(body.color);
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) return NextResponse.json({ error: "Colour must be a #rrggbb hex." }, { status: 400 });
    patch.color = color;
  }
  if (body.lineWidth != null) {
    const lineWidth = Number(body.lineWidth);
    if (!Number.isInteger(lineWidth) || lineWidth < 1 || lineWidth > 6) {
      return NextResponse.json({ error: "Line width must be from 1 to 6." }, { status: 400 });
    }
    patch.lineWidth = lineWidth;
  }
  if (body.fillOpacity != null) {
    const fillOpacity = Number(body.fillOpacity);
    if (!Number.isFinite(fillOpacity) || fillOpacity < 0 || fillOpacity > 1) {
      return NextResponse.json({ error: "Fill opacity must be from 0 to 1." }, { status: 400 });
    }
    patch.fillOpacity = fillOpacity;
  }
  if (body.text != null) patch.text = String(body.text).slice(0, 80);
  const drawing = await getStore().updateDrawing(id, patch);
  if (!drawing) return NextResponse.json({ error: "Drawing not found." }, { status: 404 });
  return NextResponse.json({ drawing });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const id = Number((await context.params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Bad id." }, { status: 400 });
  const removed = await getStore().deleteDrawing(id);
  if (!removed) return NextResponse.json({ error: "Drawing not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
