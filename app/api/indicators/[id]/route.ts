import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";
import { isMissingTableError, parseIndicatorId, parseUpdateBody, prepareUpdate } from "@/lib/indicators/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOT_FOUND = { error: "Indicator not found." };

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const id = parseIndicatorId((await context.params).id);
  if (id === null) return NextResponse.json({ error: "Bad id." }, { status: 400 });
  try {
    const indicator = await getStore().getCustomIndicator(id);
    if (!indicator) return NextResponse.json(NOT_FOUND, { status: 404 });
    return NextResponse.json({ indicator });
  } catch (error) {
    if (isMissingTableError(error)) return NextResponse.json(NOT_FOUND, { status: 404 });
    throw error;
  }
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = parseIndicatorId((await context.params).id);
  if (id === null) return NextResponse.json({ error: "Bad id." }, { status: 400 });
  const body = (await request.json().catch(() => null)) as unknown;
  const parsed = parseUpdateBody(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const store = getStore();
  const existing = await store.getCustomIndicator(id);
  if (!existing) return NextResponse.json(NOT_FOUND, { status: 404 });
  const prepared = prepareUpdate(existing, parsed.value);
  if (!prepared.ok) return NextResponse.json({ error: prepared.error }, { status: 400 });
  const indicator = await store.upsertCustomIndicator({ id, ...prepared.value.patch });
  if (!indicator) return NextResponse.json(NOT_FOUND, { status: 404 });
  const { warnings } = prepared.value;
  return NextResponse.json(warnings.length ? { indicator, warnings } : { indicator });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const id = parseIndicatorId((await context.params).id);
  if (id === null) return NextResponse.json({ error: "Bad id." }, { status: 400 });
  const removed = await getStore().deleteCustomIndicator(id);
  if (!removed) return NextResponse.json(NOT_FOUND, { status: 404 });
  return NextResponse.json({ ok: true });
}
