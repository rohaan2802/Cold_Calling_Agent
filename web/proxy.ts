import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

/**
 * LOGIN LOCK — every page and API requires a valid signed session.
 * Public: /login, POST /api/auth/login, /api/webhook (VAPI secret header),
 * and the framework assets the login page needs (/_next/static, icon).
 * Fails closed when auth env vars are missing (verifySessionToken → null).
 */
const PUBLIC_EXACT = new Set(["/login", "/api/auth/login", "/api/webhook", "/icon.svg", "/favicon.ico", "/robots.txt"]);

function isPublic(pathname: string): boolean {
  if (PUBLIC_EXACT.has(pathname)) return true;
  if (pathname.startsWith("/_next/static/")) return true;
  return false;
}

function safeNext(path: string): string {
  // Only same-site relative paths; never protocol-relative or API paths
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/api/") || path.startsWith("/login")) {
    return "/";
  }
  return path.slice(0, 512);
}

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  if (isPublic(pathname)) {
    if (pathname === "/login") {
      const session = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
      if (session) return NextResponse.redirect(new URL("/", req.url));
    }
    return NextResponse.next();
  }

  const session = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: "Please sign in." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  // Pages, static archive audio, image optimizer, everything else
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const isPageLike = !/\.[a-z0-9]{2,5}$/i.test(pathname);
  if (!isPageLike) {
    return new NextResponse("Unauthorized", { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const url = new URL("/login", req.url);
  const next = safeNext(pathname + search);
  if (next !== "/") url.searchParams.set("next", next);
  return NextResponse.redirect(url);
}

export const config = {
  // Run on everything (including public/ files like /call-archive/*) except build assets.
  matcher: ["/((?!_next/static|_next/webpack-hmr).*)"],
};
