import { NextResponse } from "next/server";
import { mergeCallsPreferArchive } from "@/lib/archive";
import { buildArchiveView } from "@/lib/archiveView";
import { requireSession } from "@/lib/apiGuard";
import { includeLiveVapi } from "@/lib/historyMode";
import { parseHiddenCallIds, sanitizeLiveCall, shouldListInHistory, vapiFetch, type VapiCall } from "@/lib/vapi";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 100;
const MAX_PAGES = 8;
const MAX_LISTED = 100;
const LIVE_TTL_MS = 30_000;
const HARD_MIN_GAP_MS = 10_000;

let liveCache: { at: number; calls: VapiCall[] } | null = null;
let liveInflight: Promise<VapiCall[]> | null = null;

async function fetchRecordedCalls(): Promise<VapiCall[]> {
  const listed: VapiCall[] = [];
  let createdAtLt: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const qs = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (createdAtLt) qs.set("createdAtLt", createdAtLt);
    const res = await vapiFetch(`/call?${qs.toString()}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error("VAPI list failed"), { status: res.status });
    const raw: VapiCall[] = Array.isArray(data) ? data : data?.results || [];
    if (!raw.length) break;
    for (const c of raw) {
      if (shouldListInHistory(c)) {
        listed.push(sanitizeLiveCall(c));
        if (listed.length >= MAX_LISTED) return listed;
      }
    }
    const oldest = raw[raw.length - 1]?.createdAt;
    if (!oldest || raw.length < PAGE_SIZE) break;
    createdAtLt = oldest;
  }
  return listed;
}

/** VAPI list cached 30 s per instance; ?hard=1 refreshes at most every 10 s. */
async function liveCalls(hard: boolean): Promise<VapiCall[]> {
  const now = Date.now();
  const fresh = liveCache && now - liveCache.at < (hard ? HARD_MIN_GAP_MS : LIVE_TTL_MS);
  if (fresh) return liveCache!.calls;
  if (liveInflight) return liveInflight;
  liveInflight = fetchRecordedCalls()
    .then((calls) => {
      liveCache = { at: Date.now(), calls };
      return calls;
    })
    .finally(() => {
      liveInflight = null;
    });
  return liveInflight;
}

export async function GET(req: Request) {
  const denied = await requireSession(req);
  if (denied) return denied;
  try {
    const url = new URL(req.url);
    const hard = url.searchParams.get("hard") === "1";
    const hidden = parseHiddenCallIds(req.headers.get("cookie"));
    const view = await buildArchiveView(hidden);

    let live: VapiCall[] = [];
    let liveError = false;
    if (includeLiveVapi()) {
      try {
        live = (await liveCalls(hard)).filter((c) => !hidden.has(c.id) && !view.deleted.has(c.id));
      } catch (err) {
        liveError = true;
        console.error("[api/calls] live VAPI list failed", err instanceof Error ? err.message : err);
        if (!view.calls.length) {
          return NextResponse.json(
            { error: "Could not load calls right now. Please try again in a moment." },
            { status: 502 }
          );
        }
      }
    }

    const calls = mergeCallsPreferArchive(view.calls, live, view.deleted).slice(0, MAX_LISTED);
    return NextResponse.json(calls, {
      headers: {
        "Cache-Control": "private, no-store",
        ...(liveError ? { "X-Live-Status": "unavailable" } : {}),
      },
    });
  } catch (err) {
    console.error("[api/calls] failed", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not load calls right now. Please try again." }, { status: 500 });
  }
}
