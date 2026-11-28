"use client";

import { useEffect, useState } from "react";

/**
 * Logout button + session-expiry watcher: any same-origin /api/* 401 sends the
 * user back to /login instead of showing a confusing error.
 */
export default function AuthControls() {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const original = window.fetch;
    let redirecting = false;
    window.fetch = async (...args: Parameters<typeof fetch>) => {
      const res = await original(...args);
      try {
        const input = args[0];
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const u = new URL(url, window.location.href);
        if (
          res.status === 401 &&
          u.origin === window.location.origin &&
          u.pathname.startsWith("/api/") &&
          !u.pathname.startsWith("/api/auth/") &&
          !redirecting
        ) {
          redirecting = true;
          const next = window.location.pathname + window.location.search;
          window.location.assign(`/login?next=${encodeURIComponent(next)}`);
        }
      } catch {
        /* ignore */
      }
      return res;
    };
    return () => {
      window.fetch = original;
    };
  }, []);

  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    } finally {
      window.location.assign("/login");
    }
  }

  return (
    <button type="button" className="nav-btn logout-btn" onClick={() => void logout()} disabled={busy}>
      {busy ? "Signing out…" : "Log out"}
    </button>
  );
}
