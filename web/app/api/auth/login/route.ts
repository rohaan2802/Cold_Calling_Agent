import { NextResponse } from "next/server";
import { verifyPassword, safeEqual } from "@/lib/password";
import { clearFailures, clientIp, isLocked, recordFailure, takeRateLimit } from "@/lib/rateLimit";
import {
  LOCKOUT,
  LOCKOUT_SCOPE_GLOBAL,
  LOCKOUT_SCOPE_IP,
  LOCKOUT_SCOPE_RATE,
  lockoutMessage,
} from "@/lib/lockoutPolicy";
import { authConfigured, createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";
import { sameOrigin } from "@/lib/apiGuard";

export const dynamic = "force-dynamic";

const GENERIC = "Wrong username or password.";

function denied(scope: "ip" | "global" | "rate", retryAfterSec: number) {
  const sec = Math.max(1, Math.ceil(retryAfterSec));
  return NextResponse.json(
    { error: lockoutMessage(scope, sec), retryAfter: sec, locked: scope !== "rate" },
    { status: 429, headers: { "Retry-After": String(sec) } }
  );
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) {
    return NextResponse.json({ error: "Request blocked." }, { status: 403 });
  }
  if (!authConfigured()) {
    // Fail closed — no defaults, no fallbacks.
    return NextResponse.json(
      { error: "Login is disabled: the server is not configured yet." },
      { status: 503 }
    );
  }

  const ip = clientIp(req);
  const ipLock = isLocked(ip);
  const globalLock = isLocked("global-user");
  if (ipLock || globalLock) {
    // Show the longer remaining wait, and which rule is binding.
    if (globalLock >= ipLock && globalLock > 0) return denied(LOCKOUT_SCOPE_GLOBAL, globalLock);
    return denied(LOCKOUT_SCOPE_IP, ipLock);
  }
  const burst = takeRateLimit(`login:${ip}`, LOCKOUT.ratePerMinute, LOCKOUT.rateWindowMs);
  if (!burst.ok) return denied(LOCKOUT_SCOPE_RATE, burst.retryAfterSec);

  const len = Number(req.headers.get("content-length") || 0);
  if (len > 2048) return NextResponse.json({ error: GENERIC }, { status: 400 });

  let body: { username?: unknown; password?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: GENERIC }, { status: 400 });
  }
  const username = typeof body.username === "string" ? body.username.slice(0, 128) : "";
  const password = typeof body.password === "string" ? body.password.slice(0, 256) : "";

  const userOk = safeEqual(username, process.env.ADMIN_USERNAME as string);
  // Always run scrypt (even on bad username) so timing does not reveal which part was wrong
  const passOk = await verifyPassword(password, process.env.ADMIN_PASSWORD_HASH as string);

  if (!userOk || !passOk) {
    recordFailure(ip, LOCKOUT.ipFailures, LOCKOUT.ipWindowMin * 60_000, LOCKOUT.ipLockMin * 60_000);
    recordFailure(
      "global-user",
      LOCKOUT.globalFailures,
      LOCKOUT.globalWindowMin * 60_000,
      LOCKOUT.globalLockMin * 60_000
    );
    await new Promise((r) => setTimeout(r, 400 + Math.floor(Math.random() * 300)));
    return NextResponse.json({ error: GENERIC }, { status: 401 });
  }

  // Clears this IP’s failure count only. The global cap ages out with its window, or on redeploy.
  clearFailures(ip);
  const token = await createSessionToken(username);
  if (!token) {
    return NextResponse.json({ error: "Login is disabled: the server is not configured yet." }, { status: 503 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
  res.headers.set("Cache-Control", "no-store");
  return res;
}
