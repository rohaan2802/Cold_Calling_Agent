import { NextResponse } from "next/server";
import { readSessionCookie, verifySessionToken } from "@/lib/session";

/**
 * Defense in depth: every protected route handler calls this even though
 * proxy.ts already blocks unauthenticated requests.
 */
export async function requireSession(req: Request): Promise<NextResponse | null> {
  const token = readSessionCookie(req.headers.get("cookie"));
  const session = await verifySessionToken(token);
  if (!session) {
    return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  }
  return null;
}

/** Same-origin check for state-changing requests (CSRF). */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") === "same-origin";
  try {
    const o = new URL(origin);
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "";
    return o.host === host;
  } catch {
    return false;
  }
}

export function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}
