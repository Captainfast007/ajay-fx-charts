import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const id = Number((await context.params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Bad id." }, { status: 400 });
  const removed = await getStore().deletePushDevice(id);
  if (!removed) return NextResponse.json({ error: "Device not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
