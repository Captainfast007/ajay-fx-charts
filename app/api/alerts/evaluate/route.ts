import { NextResponse } from "next/server";
import { runEvaluation } from "@/lib/alerts/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const result = await runEvaluation();
  return NextResponse.json(result);
}
