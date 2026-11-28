import { NextResponse } from "next/server";
import {
  archivedToVapiCall,
  findArchivedCall,
  markPermanentlyDeleted,
  removeArchivedCall,
  renameArchivedCall,
  sanitizeDisplayName,
  type ArchivedCall,
} from "@/lib/archive";
import { findVerifiedArchivedCall, isTombstoned } from "@/lib/archiveView";
import { jsonError, requireSession, sameOrigin } from "@/lib/apiGuard";
import { githubSyncConfigured, pushCallDeleteToGitHub, pushCallRenameToGitHub } from "@/lib/githubSync";
import { includeLiveVapi } from "@/lib/historyMode";
import { encodeCallId, isUuid, isValidCallId } from "@/lib/ids";
import { invalidateLiveCalls } from "@/lib/liveCache";
import { rateLimit } from "@/lib/rateLimit";
import { buildHiddenCallsCookie, isDeletedCall, parseHiddenCallIds, sanitizeLiveCall, vapiFetch } from "@/lib/vapi";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

function isReadOnlyFsError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || "");
  const code = err && typeof err === "object" && "code" in err ? String((err as { code?: string }).code || "") : "";
  return code === "EROFS" || code === "EACCES" || /EROFS|read-only file system|EACCES/i.test(msg);
}

async function guardWrite(req: Request): Promise<NextResponse | null> {
  const denied = await requireSession(req);
  if (denied) return denied;
  if (!sameOrigin(req)) return jsonError("Request blocked.", 403);
  if (!rateLimit("calls-write", 30, 60_000)) return jsonError("Too many changes at once. Wait a minute.", 429);
  return null;
}

export async function PATCH(req: Request, { params }: Params) {
  const denied = await guardWrite(req);
  if (denied) return denied;
  try {
    const { id } = await params;
    if (!isValidCallId(id)) return jsonError("Invalid call id.", 400);
    if (await isTombstoned(id, parseHiddenCallIds(req.headers.get("cookie")))) {
      return jsonError("This call was deleted.", 404);
    }
    if (Number(req.headers.get("content-length") || 0) > 2048) return jsonError("Name is too long.", 413);
    const body = (await req.json().catch(() => ({}))) as { displayName?: unknown };
    const displayName = sanitizeDisplayName(body.displayName);
    if (!displayName) return jsonError("Enter a name for this recording.", 400);

    let updated: ArchivedCall | null = null;
    let localFsBlocked = Boolean(process.env.VERCEL);
    if (!localFsBlocked) {
      try {
        updated = renameArchivedCall(id, displayName);
      } catch (err) {
        if (isReadOnlyFsError(err)) localFsBlocked = true;
        else throw err;
      }
    }

    if (!updated || localFsBlocked) {
      const github = await pushCallRenameToGitHub(id, displayName);
      if (!github.ok || !github.row) {
        const notArchived = github.detail.includes("not in the permanent archive");
        return jsonError(
          notArchived
            ? "This call is not in the permanent archive yet. Pull recordings first, then rename."
            : "Could not save the new name right now. Please try again.",
          notArchived ? 404 : 502
        );
      }
      return NextResponse.json({
        ok: true,
        renamedOnGitHub: true,
        call: archivedToVapiCall(github.row as ArchivedCall),
        note: "Name saved. It shows everywhere after the next deploy (~1 min).",
      });
    }

    void pushCallRenameToGitHub(id, displayName).catch(() => undefined);
    return NextResponse.json({ ok: true, call: archivedToVapiCall(updated) });
  } catch (err) {
    console.error("[api/calls/:id PATCH]", err instanceof Error ? err.message : err);
    return jsonError("Could not rename this recording. Please try again.", 500);
  }
}

export async function GET(req: Request, { params }: Params) {
  const denied = await requireSession(req);
  if (denied) return denied;
  try {
    const { id } = await params;
    if (!isValidCallId(id)) return jsonError("Call not found.", 404);
    const hidden = parseHiddenCallIds(req.headers.get("cookie"));
    // Same tombstone set as the list (cookie + deployed + GitHub): never fall through to VAPI
    if (await isTombstoned(id, hidden)) return jsonError("This call was deleted.", 404);

    const archived = await findVerifiedArchivedCall(id);
    if (archived) return NextResponse.json(archived.call, { headers: { "Cache-Control": "private, no-store" } });

    if (includeLiveVapi() && isUuid(id)) {
      const res = await vapiFetch(`/call/${encodeCallId(id)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return jsonError("Call not found.", res.status === 404 || res.status === 400 ? 404 : 502);
      if (isDeletedCall(data)) {
        return jsonError("This call was deleted. Recording and transcript are no longer available.", 404);
      }
      return NextResponse.json(sanitizeLiveCall(data), { headers: { "Cache-Control": "private, no-store" } });
    }
    return jsonError("Call not found.", 404);
  } catch (err) {
    console.error("[api/calls/:id GET]", err instanceof Error ? err.message : err);
    return jsonError("Could not load this call right now. Please try again.", 500);
  }
}

/**
 * Permanent delete. Order matters:
 *  1) ONE GitHub commit (tombstone + archive row + audio + manifest). If it fails we return an
 *     error and change nothing else, so the user can simply press Delete again.
 *  2) Local tombstone/files (dev only; Vercel's disk is read-only) and the hide cookie.
 *  3) Best-effort VAPI delete (UUID ids only, encoded — never arbitrary VAPI paths).
 */
export async function DELETE(req: Request, { params }: Params) {
  const denied = await guardWrite(req);
  if (denied) return denied;
  try {
    const { id } = await params;
    if (!isValidCallId(id)) return jsonError("Invalid call id.", 400);
    const hidden = parseHiddenCallIds(req.headers.get("cookie"));
    const hadArchive = Boolean(findArchivedCall(id));

    let github: { ok: boolean; detail: string } = { ok: false, detail: "GitHub sync is not configured." };
    if (githubSyncConfigured()) {
      try {
        github = await pushCallDeleteToGitHub(id);
      } catch (e) {
        github = { ok: false, detail: e instanceof Error ? e.message : "GitHub delete failed" };
      }
      if (!github.ok) {
        console.error("[api/calls/:id DELETE] github", github.detail);
        return jsonError(
          "Could not delete this recording permanently right now. Nothing was removed — please press Delete again in a minute.",
          502
        );
      }
    } else if (process.env.VERCEL) {
      console.error("[api/calls/:id DELETE] GitHub sync is not configured on this deployment");
      return jsonError("Permanent delete is not set up on this server yet. Nothing was removed.", 503);
    }

    try {
      markPermanentlyDeleted(id);
    } catch {
      /* Vercel FS is read-only — the GitHub commit + cookie cover it */
    }
    try {
      removeArchivedCall(id);
    } catch {
      /* ignore */
    }

    let deletedOnVapi = false;
    if (isUuid(id)) {
      for (let attempt = 0; attempt < 3 && !deletedOnVapi; attempt++) {
        try {
          const res = await vapiFetch(`/call/${encodeCallId(id)}`, { method: "DELETE" });
          if (res.ok || res.status === 404) deletedOnVapi = true;
        } catch {
          /* retry */
        }
      }
    }

    // Drop the cached live VAPI list so the row cannot reappear from it
    invalidateLiveCalls();

    return NextResponse.json(
      {
        ok: true,
        id,
        deletedOnVapi,
        deletedFromArchive: hadArchive,
        deletedOnGitHub: github.ok,
        permanent: true,
      },
      { headers: { "Set-Cookie": buildHiddenCallsCookie(hidden, id) } }
    );
  } catch (err) {
    console.error("[api/calls/:id DELETE]", err instanceof Error ? err.message : err);
    return jsonError("Could not delete this call. Please try again.", 500);
  }
}
