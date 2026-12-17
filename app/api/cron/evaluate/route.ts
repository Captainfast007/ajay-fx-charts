import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/auth";
import { runEvaluation } from "@/lib/alerts/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Stay inside a short function budget. Quote fetches and one webhook are the only I/O;
// overlapping callers lock each alert row and return without a second fire.

async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET is not set." }, { status: 503 });
  }
  const header = request.headers.get("authorization") || "";
  if (!safeEqual(header, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await runEvaluation();
  return NextResponse.json(result);
}

export const GET = handle;
export const POST = handle;
