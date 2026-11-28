/** RFC 7233 single-range parsing for "bytes=" (suffix, open-ended, explicit). */
export type RangeResult =
  | { kind: "none" }
  | { kind: "ok"; start: number; end: number }
  | { kind: "unsatisfiable" };

export function parseRange(header: string | null, size: number): RangeResult {
  if (!header) return { kind: "none" };
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  // Multi-range or malformed → ignore and send the full body (allowed by the RFC)
  if (!m || (m[1] === "" && m[2] === "")) return { kind: "none" };
  if (size <= 0) return { kind: "unsatisfiable" };
  let start: number;
  let end: number;
  if (m[1] === "") {
    const suffix = parseInt(m[2], 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return { kind: "unsatisfiable" };
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = parseInt(m[1], 10);
    end = m[2] === "" ? size - 1 : Math.min(parseInt(m[2], 10), size - 1);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return { kind: "none" };
    if (start >= size || start > end) return { kind: "unsatisfiable" };
  }
  return { kind: "ok", start, end };
}
