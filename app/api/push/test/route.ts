import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";
import { sendTestPush } from "@/lib/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const result = await sendTestPush(getStore());
  if (result.skipped) {
    return NextResponse.json(
      { error: "Phone push is not configured. Set the VAPID environment variables." },
      { status: 503 },
    );
  }
  return NextResponse.json(result);
}
