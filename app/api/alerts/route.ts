import { NextResponse } from "next/server";
import { parseAlertBody } from "@/lib/alerts/parse";
import { getStore } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const alerts = await getStore().listAlerts();
  return NextResponse.json({ alerts });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const parsed = parseAlertBody(body);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const alert = await getStore().createAlert(parsed);
  return NextResponse.json({ alert }, { status: 201 });
}
