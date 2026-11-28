import type { VapiCall } from "@/lib/vapi";

/**
 * Per-instance cache of the live VAPI call list, shared by /api/calls and the delete route
 * so a delete can drop it immediately (a fetch that started before the delete is not stored).
 */
type Entry = { at: number; calls: VapiCall[] };

let entry: Entry | null = null;
let inflight: Promise<VapiCall[]> | null = null;
let generation = 0;

/** Cached list if it is younger than maxAgeMs, else null. */
export function readLiveCache(maxAgeMs: number): VapiCall[] | null {
  return entry && Date.now() - entry.at < maxAgeMs ? entry.calls : null;
}

/** Run (or join) a single live fetch and cache its result. */
export function startLiveFetch(fetcher: () => Promise<VapiCall[]>): Promise<VapiCall[]> {
  if (inflight) return inflight;
  const gen = generation;
  const p: Promise<VapiCall[]> = fetcher()
    .then((calls) => {
      if (gen === generation) entry = { at: Date.now(), calls };
      return calls;
    })
    .finally(() => {
      if (inflight === p) inflight = null;
    });
  inflight = p;
  return p;
}

/** Forget the cached list (called after a delete). */
export function invalidateLiveCalls(): void {
  generation += 1;
  entry = null;
  inflight = null;
}
