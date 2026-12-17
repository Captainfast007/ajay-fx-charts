import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Authenticated history. Session cookie or Authorization: Bearer $APP_PASSWORD. */
export async function GET(request: Request) {
  const since = new URL(request.url).searchParams.get("since");
  if (since && !Number.isFinite(Date.parse(since))) {
    return NextResponse.json({ error: "since must be an ISO timestamp." }, { status: 400 });
  }
  const events = await getStore().listEvents(since, 200);
  return NextResponse.json({ events });
}
