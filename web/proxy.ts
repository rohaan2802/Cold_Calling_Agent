import { NextResponse, type NextRequest } from "next/server";
import { isValidCallId } from "@/lib/ids";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { parseHiddenCallIds } from "@/lib/vapi";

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

/** Direct static archive audio: /call-archive/audio/<id>.<ext> */
const STATIC_AUDIO_RE = /^\/call-archive\/audio\/([^/]+)\.(?:mp3|wav|ogg|webm)$/i;

function notFound(): NextResponse {
  return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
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
  if (session) {
    // A deleted (tombstoned) recording must not stay reachable through its static file path
    const m = STATIC_AUDIO_RE.exec(pathname);
    if (m) {
      let id = "";
      try {
        id = decodeURIComponent(m[1]);
      } catch {
        return notFound();
      }
      if (!isValidCallId(id)) return notFound();
      const { isTombstoned } = await import("@/lib/archiveView");
      if (await isTombstoned(id, parseHiddenCallIds(req.headers.get("cookie")))) return notFound();
    }
    return NextResponse.next();
  }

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
