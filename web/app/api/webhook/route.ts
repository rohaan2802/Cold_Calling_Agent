import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { triggerArchiveWorkflow } from "@/lib/githubSync";
import { isUuid } from "@/lib/ids";
import { safeEqual } from "@/lib/password";
import { rateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

/** Recently dispatched call ids (per instance) — VAPI may retry the same report. */
const recent = new Map<string, number>();
const DEDUPE_MS = 10 * 60_000;
const MAX_BODY_BYTES = 2 * 1024 * 1024;

/**
 * VAPI server URL webhook. Public path (no login cookie), so it must carry the
 * shared secret configured in VAPI ("Server URL secret" → X-Vapi-Secret header).
 * Missing VAPI_WEBHOOK_SECRET → every request is rejected.
 */
function authorized(req: Request): boolean {
  const secret = process.env.VAPI_WEBHOOK_SECRET || "";
  if (secret.length < 24) return false;
  const header = req.headers.get("x-vapi-secret") || "";
  const auth = req.headers.get("authorization") || "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  return (header !== "" && safeEqual(header, secret)) || (bearer !== "" && safeEqual(bearer, secret));
}

export async function POST(req: Request) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (Number(req.headers.get("content-length") || 0) > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }
  let payload: { message?: Record<string, unknown> } & Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const message = (payload?.message || payload) as {
    type?: string;
    call?: { id?: string };
  };
  if (message?.type && message.type !== "end-of-call-report") {
    return NextResponse.json({ ok: true, ignored: String(message.type).slice(0, 40) });
  }

  const callId = typeof message?.call?.id === "string" && isUuid(message.call.id) ? message.call.id : null;
  const now = Date.now();
  for (const [k, t] of recent) if (now - t > DEDUPE_MS) recent.delete(k);
  if (callId && recent.has(callId)) {
    return NextResponse.json({ ok: true, deduped: true });
  }
  if (!rateLimit("webhook-dispatch", 30, 3_600_000)) {
    return NextResponse.json({ ok: true, throttled: true });
  }
  if (callId) recent.set(callId, now);

  // Local dev only: archive straight into web/public/call-archive
  if (!process.env.VERCEL) {
    try {
      const script = path.join(process.cwd(), "..", "scripts", "archive-recordings.js");
      if (fs.existsSync(script)) {
        spawn(process.execPath, [script], {
          cwd: path.join(process.cwd(), ".."),
          detached: true,
          stdio: "ignore",
          env: { ...process.env, ARCHIVE_MAX_PAGES: process.env.ARCHIVE_MAX_PAGES || "2" },
        }).unref();
      }
    } catch {
      /* ignore */
    }
  }

  let dispatched = false;
  try {
    const github = await triggerArchiveWorkflow(callId ? `end-of-call:${callId}` : "end-of-call");
    dispatched = github.ok;
    if (!github.ok) console.error("[api/webhook] dispatch failed", github.detail);
  } catch (err) {
    console.error("[api/webhook] dispatch error", err instanceof Error ? err.message : err);
  }
  if (!dispatched && callId) recent.delete(callId); // allow VAPI retry to try again
  return NextResponse.json({ ok: true, dispatched });
}
