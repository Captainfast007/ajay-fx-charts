import { NextResponse } from "next/server";
import { safeEqual, sessionMaxAgeSec, signSession } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const password = process.env.APP_PASSWORD;
  const secret = process.env.APP_SECRET;
  if (!password || !secret) {
    return NextResponse.json(
      { error: "Set APP_PASSWORD and APP_SECRET in the environment before signing in." },
      { status: 503 },
    );
  }
  const body = (await request.json().catch(() => null)) as { password?: string } | null;
  if (!body?.password || !safeEqual(body.password, password)) {
    return NextResponse.json({ error: "Wrong password." }, { status: 401 });
  }
  const token = await signSession(secret, Date.now() + sessionMaxAgeSec() * 1000);
  const response = NextResponse.json({ ok: true });
  response.cookies.set("fx_session", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: sessionMaxAgeSec(),
  });
  return response;
}
