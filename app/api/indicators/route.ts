import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";
import {
  MAX_INDICATORS,
  MISSING_TABLE_WARNING,
  isMissingTableError,
  parseCreateBody,
  prepareCreate,
} from "@/lib/indicators/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const indicators = await getStore().listCustomIndicators();
    return NextResponse.json({ indicators });
  } catch (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json({ indicators: [], warning: MISSING_TABLE_WARNING });
    }
    throw error;
  }
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as unknown;
  const parsed = parseCreateBody(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const store = getStore();
  if ((await store.listCustomIndicators()).length >= MAX_INDICATORS) {
    return NextResponse.json({ error: `You can save at most ${MAX_INDICATORS} custom indicators.` }, { status: 400 });
  }
  const prepared = prepareCreate(parsed.value);
  if (!prepared.ok) return NextResponse.json({ error: prepared.error }, { status: 400 });
  const indicator = await store.upsertCustomIndicator(prepared.value.input);
  const { warnings } = prepared.value;
  return NextResponse.json(warnings.length ? { indicator, warnings } : { indicator }, { status: 201 });
}
