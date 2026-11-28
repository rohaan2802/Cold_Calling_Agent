/**
 * Call ids accepted by the API. Anything else is rejected before it can reach
 * VAPI, GitHub, or the filesystem (prevents path traversal like "../assistant").
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEMO_RE = /^demo-[a-z0-9]+(?:-[a-z0-9]+){0,4}$/;

export function isUuid(id: unknown): id is string {
  return typeof id === "string" && UUID_RE.test(id);
}

export function isDemoId(id: unknown): id is string {
  return typeof id === "string" && id.length <= 48 && DEMO_RE.test(id);
}

/** UUID (real VAPI call) or demo-… (seeded sample). */
export function isValidCallId(id: unknown): id is string {
  return isUuid(id) || isDemoId(id);
}

/** Path-segment-safe id (always validate first). */
export function encodeCallId(id: string): string {
  return encodeURIComponent(id);
}
