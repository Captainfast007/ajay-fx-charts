import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";
import { vapidConfig } from "@/lib/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const config = vapidConfig();
  const devices = await getStore().listPushDevices();
  return NextResponse.json({
    configured: config != null,
    publicKey: config?.publicKey ?? null,
    devices: devices.map((device) => ({
      id: device.id,
      label: deviceLabel(device.userAgent, device.endpoint),
      createdAt: device.createdAt,
      lastSeenAt: device.lastSeenAt,
    })),
  });
}

function deviceLabel(userAgent: string | null, endpoint: string): string {
  const ua = userAgent || "";
  if (/iPhone|iPad/.test(ua)) return "iPhone";
  if (/Android/.test(ua)) return "Android";
  if (/Mac OS|Macintosh/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows";
  try {
    return new URL(endpoint).host;
  } catch {
    return "This device";
  }
}
