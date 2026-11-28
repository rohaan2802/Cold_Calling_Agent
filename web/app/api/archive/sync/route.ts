import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { NextResponse } from "next/server";
import { buildArchiveView } from "@/lib/archiveView";
import { jsonError, requireSession, sameOrigin } from "@/lib/apiGuard";
import { triggerArchiveWorkflow } from "@/lib/githubSync";
import { parseHiddenCallIds } from "@/lib/vapi";

export const dynamic = "force-dynamic";

/** One Pull per 60 s per instance (the workflow also queues at most one pending run). */
let lastDispatchAt = 0;
const DISPATCH_COOLDOWN_MS = 60_000;

export async function POST(req: Request) {
  const denied = await requireSession(req);
  if (denied) return denied;
  if (!sameOrigin(req)) return jsonError("Request blocked.", 403);
  try {
    if (process.env.VERCEL) {
      const now = Date.now();
      if (now - lastDispatchAt < DISPATCH_COOLDOWN_MS) {
        return NextResponse.json({
          ok: true,
          mode: "github-dispatch",
          detail: "A Pull is already running. New recordings appear in about a minute.",
          coalesced: true,
        });
      }
      const github = await triggerArchiveWorkflow("manual-sync-button");
      if (!github.ok) {
        console.error("[api/archive/sync] dispatch failed", github.detail);
        return jsonError("Could not start the archive Pull right now. Please try again later.", 503);
      }
      lastDispatchAt = now;
      return NextResponse.json({
        ok: true,
        mode: "github-dispatch",
        detail: "Pull started. New recordings show (A) once their audio is on GitHub (~1–3 min).",
      });
    }

    // Local dev: run the archive script directly
    const candidates = [
      path.join(process.cwd(), "..", "scripts", "archive-recordings.js"),
      path.join(process.cwd(), "scripts", "archive-recordings.js"),
    ];
    const scriptPath = candidates.find((p) => fs.existsSync(p));
    if (!scriptPath) return jsonError("Archive script not found.", 500);
    const repoRoot = path.resolve(path.dirname(scriptPath), "..");
    const timeoutMs = Number(process.env.ARCHIVE_SYNC_TIMEOUT_MS || 120000);
    const code: number = await new Promise((resolve) => {
      const child = spawn(process.execPath, [scriptPath], {
        cwd: repoRoot,
        stdio: "inherit",
        env: { ...process.env, ARCHIVE_MAX_PAGES: process.env.ARCHIVE_MAX_PAGES || "3" },
      });
      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          /* ignore */
        }
        resolve(124);
      }, timeoutMs);
      child.on("exit", (c) => {
        clearTimeout(timer);
        resolve(c ?? 1);
      });
    });
    if (code === 124) return jsonError("Pull timed out. Try again.", 504);
    // exit 2 = some recordings could not be archived (reported, not fatal)
    if (code !== 0 && code !== 2) return jsonError("Pull failed. Check the server log.", 500);

    const view = await buildArchiveView(new Set());
    return NextResponse.json({
      ok: true,
      mode: "local",
      total: view.calls.length,
      verified: view.calls.filter((c) => c.archiveVerified).length,
      incomplete: code === 2,
      updatedAt: view.updatedAt,
    });
  } catch (err) {
    console.error("[api/archive/sync POST]", err instanceof Error ? err.message : err);
    return jsonError("Pull failed. Please try again.", 500);
  }
}

/** Archive status for the history header + Pull polling (one cheap request). */
export async function GET(req: Request) {
  const denied = await requireSession(req);
  if (denied) return denied;
  const view = await buildArchiveView(parseHiddenCallIds(req.headers.get("cookie")));
  const real = view.calls.filter((c) => !c.demo);
  return NextResponse.json(
    {
      total: view.calls.length,
      verified: view.calls.filter((c) => c.archiveVerified).length,
      pending: real.filter((c) => !c.archiveVerified).map((c) => c.id),
      updatedAt: view.updatedAt,
      githubCommit: view.remote?.commitSha?.slice(0, 7) || null,
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
