"use client";

import { useEffect, useState } from "react";
import { formatWait } from "@/lib/lockoutPolicy";

export default function LoginForm({ next }: { next: string }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [lockedFor, setLockedFor] = useState(0);

  const locked = lockedFor > 0;

  useEffect(() => {
    if (lockedFor <= 0) return;
    const t = setTimeout(() => {
      setLockedFor((s) => {
        const next = Math.max(0, s - 1);
        if (next === 0) setError("");
        return next;
      });
    }, 1000);
    return () => clearTimeout(t);
  }, [lockedFor]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (lockedFor > 0) return;
    if (!username || !password) {
      setError("Enter your username and password.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const retry =
          typeof data.retryAfter === "number" && data.retryAfter > 0
            ? Math.ceil(data.retryAfter)
            : Number(res.headers.get("Retry-After") || 0);
        const base = typeof data.error === "string" ? data.error : "Could not sign in. Try again.";
        if (res.status === 429 && retry > 0) setLockedFor(retry);
        setError(base);
        setPassword("");
        return;
      }
      window.location.assign(next || "/");
    } catch {
      setError("Network problem. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const waitText = locked ? formatWait(lockedFor) : "";
  const alert = locked ? error.replace(/\bTry again in [^.]+\./, `Try again in ${waitText}.`) : error;

  return (
    <form className="login-form" onSubmit={onSubmit} noValidate>
      <label htmlFor="login-user">Username</label>
      <input
        id="login-user"
        name="username"
        autoComplete="username"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        maxLength={128}
        required
        disabled={busy || locked}
      />
      <label htmlFor="login-pass">Password</label>
      <input
        id="login-pass"
        name="password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        maxLength={256}
        required
        disabled={busy || locked}
      />
      <button type="submit" className="nav-btn primary login-btn" disabled={busy || locked}>
        {busy ? "Signing in…" : locked ? `Locked — try again in ${waitText}` : "Sign in"}
      </button>
      {alert && (
        <p className="error-box" role="alert">
          {alert}
        </p>
      )}
    </form>
  );
}
