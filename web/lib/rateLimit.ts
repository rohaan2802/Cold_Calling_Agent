/**
 * Small in-memory limiter. Per server instance (Vercel can run several), so it
 * is a brake, not a wall — the long random password is the real protection.
 */
type Bucket = { count: number; resetAt: number; lockedUntil?: number };
const buckets = new Map<string, Bucket>();

function sweep(now: number) {
  if (buckets.size < 5000) return;
  for (const [k, b] of buckets) {
    if (b.resetAt < now && (!b.lockedUntil || b.lockedUntil < now)) buckets.delete(k);
  }
}

/** Returns whether the request is allowed, plus seconds until the window resets if not. */
export function takeRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { ok: boolean; retryAfterSec: number } {
  const now = Date.now();
  sweep(now);
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterSec: 0 };
  }
  b.count += 1;
  if (b.count <= limit) return { ok: true, retryAfterSec: 0 };
  return { ok: false, retryAfterSec: Math.max(1, Math.ceil((b.resetAt - now) / 1000)) };
}

/** Returns true if allowed. Counts every call. */
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  return takeRateLimit(key, limit, windowMs).ok;
}

/** Login lockout: N failures in window → locked for lockMs. */
export function isLocked(key: string): number {
  const b = buckets.get(`lock:${key}`);
  const now = Date.now();
  if (b?.lockedUntil && b.lockedUntil > now) return Math.ceil((b.lockedUntil - now) / 1000);
  return 0;
}

export function recordFailure(key: string, maxFailures = 5, windowMs = 15 * 60_000, lockMs = 15 * 60_000) {
  const k = `lock:${key}`;
  const now = Date.now();
  let b = buckets.get(k);
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + windowMs };
    buckets.set(k, b);
  }
  b.count += 1;
  if (b.count >= maxFailures) b.lockedUntil = now + lockMs;
}

export function clearFailures(key: string) {
  buckets.delete(`lock:${key}`);
}

/**
 * Client IP. On Vercel, x-vercel-forwarded-for / x-real-ip are set by the edge (not spoofable).
 * The global lockout in the login route still caps attempts if a header is forged elsewhere.
 */
export function clientIp(req: Request): string {
  const trusted = req.headers.get("x-vercel-forwarded-for") || req.headers.get("x-real-ip") || "";
  const xff = req.headers.get("x-forwarded-for") || "";
  return ((trusted.split(",")[0] || xff.split(",")[0] || "unknown").trim()).slice(0, 64);
}
