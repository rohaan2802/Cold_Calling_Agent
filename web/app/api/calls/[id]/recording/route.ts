import fs from "fs";
import { NextResponse } from "next/server";
import { archiveAudioPublicUrl, contentTypeForFile } from "@/lib/archive";
import { findArchiveAudioFile, type LocalAudio } from "@/lib/archive";
import { findVerifiedArchivedCall, isTombstoned } from "@/lib/archiveView";
import { jsonError, requireSession } from "@/lib/apiGuard";
import { fetchArchiveAudioFromGitHub } from "@/lib/githubSync";
import { includeLiveVapi } from "@/lib/historyMode";
import { parseRange } from "@/lib/httpRange";
import { encodeCallId, isUuid, isValidCallId } from "@/lib/ids";
import { isDeletedCall, parseHiddenCallIds, vapiFetch } from "@/lib/vapi";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Above this, hand the browser the static CDN file (no function body-size limit). */
const MAX_STREAM_BYTES = 4 * 1024 * 1024;

const PASS_HEADERS = ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"];

function passThrough(upstream: Response, fallbackType: string, extra: Record<string, string> = {}): Response {
  const headers = new Headers();
  for (const h of PASS_HEADERS) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  const ct = headers.get("content-type") || "";
  if (!ct.startsWith("audio/")) headers.set("content-type", fallbackType);
  headers.set("accept-ranges", "bytes");
  headers.set("cache-control", "private, no-store");
  headers.set("x-content-type-options", "nosniff");
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  return new Response(upstream.body, { status: upstream.status === 206 ? 206 : 200, headers });
}

/** Serve a local file with correct single-range semantics. */
function streamLocal(file: LocalAudio, rangeHeader: string | null, download: string | null): Response {
  const base: Record<string, string> = {
    "Content-Type": file.contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    "X-Recording-Source": "archive",
  };
  if (download) base["Content-Disposition"] = `attachment; filename="${download}"`;
  const r = parseRange(rangeHeader, file.size);
  if (r.kind === "unsatisfiable") {
    return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${file.size}` } });
  }
  const start = r.kind === "ok" ? r.start : 0;
  const end = r.kind === "ok" ? r.end : file.size - 1;
  // Files here are ≤ 4 MB (bigger ones redirect to the static CDN copy): read exactly the
  // requested slice so the response carries a real Content-Length (seeking works everywhere).
  const length = end - start + 1;
  const buf = Buffer.alloc(length);
  const fd = fs.openSync(file.path, "r");
  try {
    fs.readSync(fd, buf, 0, length, start);
  } finally {
    fs.closeSync(fd);
  }
  return new Response(new Uint8Array(buf), {
    status: r.kind === "ok" ? 206 : 200,
    headers: {
      ...base,
      "Content-Length": String(end - start + 1),
      ...(r.kind === "ok" ? { "Content-Range": `bytes ${start}-${end}/${file.size}` } : {}),
    },
  });
}

function downloadName(id: string, ext: string): string {
  return `vantora-call-${id.slice(0, 8)}.${ext}`;
}

/**
 * Order: 1) verified file in this deploy  2) verified file on GitHub main
 *        3) live VAPI (signed URL, no auth forwarded)  4) clear 404 JSON.
 * Never redirects to a path that was not confirmed to exist.
 */
export async function GET(req: Request, { params }: Params) {
  const denied = await requireSession(req);
  if (denied) return denied;
  try {
    const { id } = await params;
    if (!isValidCallId(id)) return jsonError("Recording not found.", 404);
    const range = req.headers.get("range");
    const wantDownload = new URL(req.url).searchParams.get("download") === "1";

    // Tombstoned (cookie + deployed + GitHub deleted.json): no local file, no GitHub file, no VAPI
    if (await isTombstoned(id, parseHiddenCallIds(req.headers.get("cookie")))) {
      return jsonError("This recording was deleted.", 404);
    }

    // 1) Deployed / local archive file (verified ≥1 KB on disk)
    const local = findArchiveAudioFile(id);
    if (local) {
      const ext = local.rel.split(".").pop() || "mp3";
      if (local.size > MAX_STREAM_BYTES) {
        // Static CDN serves ranges natively and has no 4.5 MB function limit (still behind login)
        return NextResponse.redirect(new URL(archiveAudioPublicUrl(id, ext), req.url), 302);
      }
      return streamLocal(local, range, wantDownload ? downloadName(id, ext) : null);
    }

    // 2) GitHub main (Action pushed, Vercel not redeployed yet) — only if the tree has the file
    const archived = await findVerifiedArchivedCall(id);
    if (archived?.row.recordingFile) {
      const gh = await fetchArchiveAudioFromGitHub(archived.row.recordingFile, range);
      if (gh) {
        const ext = archived.row.recordingFile.split(".").pop() || "mp3";
        return passThrough(gh, contentTypeForFile(archived.row.recordingFile), {
          "x-recording-source": "github",
          ...(wantDownload ? { "content-disposition": `attachment; filename="${downloadName(id, ext)}"` } : {}),
        });
      }
    }

    // 3) Live VAPI (until archived). UUID only, encoded; signed URL fetched without our key.
    if (includeLiveVapi() && isUuid(id) && process.env.VAPI_API_KEY) {
      const callRes = await vapiFetch(`/call/${encodeCallId(id)}`);
      if (callRes.ok) {
        const call = await callRes.json().catch(() => ({}));
        if (isDeletedCall(call)) return jsonError("This recording was deleted with the call.", 404);
        const mono = await fetch(`https://api.vapi.ai/call/${encodeCallId(id)}/mono-recording`, {
          headers: { Authorization: `Bearer ${process.env.VAPI_API_KEY}` },
          redirect: "manual",
          cache: "no-store",
        });
        const location = mono.headers.get("location");
        if (mono.status >= 300 && mono.status < 400 && location && /^https:\/\//.test(location)) {
          const signed = await fetch(location, {
            headers: range ? { Range: range } : undefined,
            cache: "no-store",
          });
          const ct = signed.headers.get("content-type") || "";
          const len = Number(signed.headers.get("content-length") || 0);
          // A ranged 206 has a tiny Content-Length (e.g. the player's bytes=0-1 probe).
          // Use the Content-Range total so real recordings still pass the stub floor.
          const totalMatch = /\/(\d+)\s*$/.exec(signed.headers.get("content-range") || "");
          const total = totalMatch ? Number(totalMatch[1]) : len;
          const sizeOk =
            signed.status === 206
              ? !totalMatch || total === 0 || total >= 64
              : len === 0 || len >= 64;
          if ((signed.ok || signed.status === 206) && signed.body && !/xml|json|html/.test(ct) && sizeOk) {
            return passThrough(signed, "audio/mpeg", {
              "x-recording-source": "vapi",
              ...(wantDownload ? { "content-disposition": `attachment; filename="${downloadName(id, "mp3")}"` } : {}),
            });
          }
          if (signed.status === 416) {
            return new Response(null, { status: 416, headers: { "Content-Range": signed.headers.get("content-range") || "bytes */0" } });
          }
        }
        if (archived?.call.archivePending) {
          return jsonError("This recording is still being archived. Try again in a minute.", 404);
        }
        return jsonError("This recording is not ready yet. Wait a moment after the call ends, then refresh.", 404);
      }
    }

    if (archived) {
      return jsonError("This recording is still being archived. Try again in a minute.", 404);
    }
    return jsonError("Recording not available. It may have expired on VAPI before it was archived.", 404);
  } catch (err) {
    console.error("[api/calls/:id/recording]", err instanceof Error ? err.message : err);
    return jsonError("Could not load this recording right now. Please try again.", 500);
  }
}
