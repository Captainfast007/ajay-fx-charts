import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";
import type { AlertPatch } from "@/lib/db/types";
import type { Direction, RepeatMode } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = Number((await context.params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Bad id." }, { status: 400 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Expected a JSON body." }, { status: 400 });
  const patch: AlertPatch = {};
  if (body.price != null) {
    const price = Number(body.price);
    if (!(price > 0) || !Number.isFinite(price)) return NextResponse.json({ error: "Price must be positive." }, { status: 400 });
    patch.price = price;
  }
  if (body.direction != null) {
    const direction = String(body.direction);
    if (direction !== "up" && direction !== "down" && direction !== "either") {
      return NextResponse.json({ error: "Direction must be up, down, or either." }, { status: 400 });
    }
    patch.direction = direction as Direction;
  }
  if (body.repeatMode != null || body.repeat != null) {
    const repeatMode = String(body.repeatMode || body.repeat);
    if (repeatMode !== "once" && repeatMode !== "every") {
      return NextResponse.json({ error: "Repeat must be once or every." }, { status: 400 });
    }
    patch.repeatMode = repeatMode as RepeatMode;
  }
  if (body.enabled != null) patch.enabled = Boolean(body.enabled);
  const alert = await getStore().updateAlert(id, patch);
  if (!alert) return NextResponse.json({ error: "Alert not found." }, { status: 404 });
  return NextResponse.json({ alert });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const id = Number((await context.params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Bad id." }, { status: 400 });
  const ok = await getStore().deleteAlert(id);
  if (!ok) return NextResponse.json({ error: "Alert not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
