import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";
import { vapidConfig } from "@/lib/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!vapidConfig()) {
    return NextResponse.json(
      { error: "Phone push is not configured. Set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_SUBJECT." },
      { status: 503 },
    );
  }
  const body = (await request.json().catch(() => null)) as {
    endpoint?: string;
    keys?: { p256dh?: string; auth?: string };
  } | null;
  const endpoint = body?.endpoint?.trim() || "";
  const p256dh = body?.keys?.p256dh?.trim() || "";
  const auth = body?.keys?.auth?.trim() || "";
  if (!endpoint.startsWith("https://") || !p256dh || !auth) {
    return NextResponse.json({ error: "Expected a Web Push subscription with an https endpoint." }, { status: 400 });
  }
  const userAgent = request.headers.get("user-agent")?.slice(0, 300) ?? null;
  const device = await getStore().savePushDevice({ endpoint, p256dh, auth, userAgent });
  return NextResponse.json({ id: device.id }, { status: 201 });
}
