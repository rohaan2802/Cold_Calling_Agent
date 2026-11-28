/**
 * Signed session cookie (HMAC-SHA256 via Web Crypto — works in proxy + routes).
 * Fails closed: if SESSION_SECRET / ADMIN_* are missing or weak, nobody can log in
 * and every protected request is rejected.
 */
export const SESSION_COOKIE = "cca_session";
export const SESSION_TTL_SECONDS = 12 * 60 * 60; // 12h

type SessionPayload = { u: string; iat: number; exp: number };

const enc = new TextEncoder();

function b64urlFromBytes(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function bytesFromB64url(s: string): Uint8Array | null {
  try {
    const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function sessionSecret(): string | null {
  const s = process.env.SESSION_SECRET || "";
  return s.length >= 32 ? s : null;
}

/** True only when every auth env var is present and well-formed. */
export function authConfigured(): boolean {
  const user = process.env.ADMIN_USERNAME || "";
  const hash = process.env.ADMIN_PASSWORD_HASH || "";
  return Boolean(sessionSecret() && user.length >= 3 && /^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/.test(hash));
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function createSessionToken(username: string): Promise<string | null> {
  const secret = sessionSecret();
  if (!secret || !authConfigured()) return null;
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = { u: username, iat: now, exp: now + SESSION_TTL_SECONDS };
  const body = b64urlFromBytes(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(body)));
  return `${body}.${b64urlFromBytes(sig)}`;
}

export async function verifySessionToken(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token || token.length > 1024) return null;
  const secret = sessionSecret();
  if (!secret || !authConfigured()) return null;
  const [body, sig, extra] = token.split(".");
  if (!body || !sig || extra !== undefined) return null;
  const sigBytes = bytesFromB64url(sig);
  if (!sigBytes) return null;
  const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), sigBytes as BufferSource, enc.encode(body));
  if (!ok) return null;
  const raw = bytesFromB64url(body);
  if (!raw) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(raw)) as SessionPayload;
    const now = Math.floor(Date.now() / 1000);
    if (typeof p.u !== "string" || typeof p.exp !== "number" || p.exp <= now) return null;
    // Username must still match the configured admin (rotating ADMIN_USERNAME logs everyone out)
    if (p.u !== process.env.ADMIN_USERNAME) return null;
    return p;
  } catch {
    return null;
  }
}

export function sessionCookieOptions(maxAge = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" || process.env.COOKIE_SECURE === "1",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

/** Read the session cookie from a raw Cookie header. */
export function readSessionCookie(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === SESSION_COOKIE) return v.join("=");
  }
  return null;
}
