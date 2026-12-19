import { NextResponse } from "next/server";
import { safeEqual, verifySession } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_WS_SYMBOLS = 8;
const NO_STORE = { "Cache-Control": "no-store" };

/** Same gate as middleware.ts: Bearer APP_PASSWORD or a valid fx_session cookie. */
async function isAuthenticated(request: Request): Promise<boolean> {
  const password = process.env.APP_PASSWORD || "";
  const header = request.headers.get("authorization") || "";
  const bearer = header.slice(0, 7).toLowerCase() === "bearer " ? header.slice(7) : "";
  if (bearer && password && safeEqual(bearer, password)) return true;
  const cookie = request.headers.get("cookie") || "";
  const match = cookie.match(/(?:^|;\s*)fx_session=([^;]+)/);
  const token = match ? decodeURIComponent(match[1]) : undefined;
  return verifySession(process.env.APP_SECRET || "", token);
}

/**
 * Hands the signed-in browser the Twelve Data key so it can open the price
 * WebSocket directly (Twelve Data authenticates sockets with ?apikey=).
 * Never cached, never served without a session.
 */
export async function GET(request: Request) {
  if (!(await isAuthenticated(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  const apiKey = process.env.TWELVE_DATA_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({ enabled: false, provider: "none", maxSymbols: 0 }, { headers: NO_STORE });
  }
  return NextResponse.json(
    { enabled: true, provider: "twelvedata", apiKey, maxSymbols: MAX_WS_SYMBOLS },
    { headers: NO_STORE },
  );
}
