import { NextResponse, type NextRequest } from "next/server";
import { safeEqual, verifySession } from "@/lib/auth";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (
    pathname === "/login" ||
    pathname.startsWith("/api/auth/") ||
    pathname.startsWith("/api/cron/") ||
    pathname === "/sw.js" ||
    pathname === "/manifest.webmanifest" ||
    pathname.startsWith("/icons/")
  ) {
    return NextResponse.next();
  }
  const password = process.env.APP_PASSWORD || "";
  const header = request.headers.get("authorization") || "";
  const bearer = header.slice(0, 7).toLowerCase() === "bearer " ? header.slice(7) : "";
  if (bearer && password && safeEqual(bearer, password)) return NextResponse.next();
  const ok = await verifySession(process.env.APP_SECRET || "", request.cookies.get("fx_session")?.value);
  if (ok) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  if (pathname !== "/") url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
