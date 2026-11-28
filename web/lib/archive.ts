import fs from "fs";
import path from "path";
import type { VapiCall } from "@/lib/vapi";
import { isValidCallId } from "@/lib/ids";

/** Smaller than this is a VAPI stub / failed download, never a real recording. */
export const MIN_AUDIO_BYTES = 1024;

export type ArchivedCall = {
  id: string;
  type?: string;
  status?: string;
  endedReason?: string;
  startedAt?: string;
  endedAt?: string;
  createdAt?: string;
  cost?: number;
  customer?: { number?: string; name?: string };
  phoneNumberId?: string;
  assistantId?: string;
  transcript?: string;
  summary?: string;
  recordingFile: string;
  archivedAt: string;
  source?: string;
  demo?: boolean;
  permanentDemo?: boolean;
  voiceNote?: string;
  /** User-editable label shown in history / detail */
  displayName?: string;
};

export type ArchiveIndex = {
  updatedAt: string;
  calls: ArchivedCall[];
};

const AUDIO_FILE_RE = /^audio\/[A-Za-z0-9-]{1,64}\.(mp3|wav|ogg|webm)$/;

function archiveRoot(): string {
  return path.join(process.cwd(), "public", "call-archive");
}

export function archiveIndexPath(): string {
  return path.join(archiveRoot(), "index.json");
}

export function deletedIdsPath(): string {
  return path.join(archiveRoot(), "deleted.json");
}

export function archiveAudioPath(id: string, ext = "mp3"): string {
  if (!isValidCallId(id)) throw new Error("invalid call id");
  if (!["mp3", "wav", "ogg", "webm"].includes(ext)) throw new Error("invalid extension");
  return path.join(archiveRoot(), "audio", `${id}.${ext}`);
}

export function archiveAudioPublicUrl(id: string, ext = "mp3"): string {
  return `/call-archive/audio/${encodeURIComponent(id)}.${ext}`;
}

/** Normalise an index recordingFile ("audio/x.mp3", "/call-archive/audio/x.mp3") or null if unsafe. */
export function normalizeRecordingFile(recordingFile: string | undefined | null): string | null {
  if (!recordingFile || typeof recordingFile !== "string") return null;
  const rel = recordingFile.replace(/^\/+/, "").replace(/^call-archive\//, "");
  return AUDIO_FILE_RE.test(rel) ? rel : null;
}

export function contentTypeForFile(file: string): string {
  const lower = file.toLowerCase();
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".ogg")) return "audio/ogg";
  if (lower.endsWith(".webm")) return "audio/webm";
  return "audio/mpeg";
}

export type LocalAudio = { path: string; size: number; contentType: string; rel: string };

/** Audio for this row that is really on disk (deployed bundle / local clone). */
export function localAudioForRow(row: Pick<ArchivedCall, "id" | "recordingFile">): LocalAudio | null {
  const rel = normalizeRecordingFile(row.recordingFile);
  if (!rel || !isValidCallId(row.id)) return null;
  const abs = path.join(archiveRoot(), rel);
  if (!abs.startsWith(archiveRoot() + path.sep)) return null;
  try {
    const st = fs.statSync(abs);
    if (!st.isFile() || st.size < MIN_AUDIO_BYTES) return null;
    return { path: abs, size: st.size, contentType: contentTypeForFile(rel), rel };
  } catch {
    return null;
  }
}

export function readArchiveIndex(): ArchiveIndex {
  try {
    const file = archiveIndexPath();
    if (!fs.existsSync(file)) {
      return { updatedAt: new Date(0).toISOString(), calls: [] };
    }
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    const calls = Array.isArray(raw?.calls) ? raw.calls : [];
    return {
      updatedAt: String(raw?.updatedAt || new Date(0).toISOString()),
      calls: calls.filter((c: ArchivedCall) => c && isValidCallId(c.id)),
    };
  } catch {
    return { updatedAt: new Date(0).toISOString(), calls: [] };
  }
}

export function writeArchiveIndex(index: ArchiveIndex): void {
  const root = archiveRoot();
  fs.mkdirSync(path.join(root, "audio"), { recursive: true });
  fs.writeFileSync(
    archiveIndexPath(),
    JSON.stringify({ updatedAt: new Date().toISOString(), calls: index.calls }, null, 2) + "\n",
    "utf8"
  );
}

export function readDeletedIds(): Set<string> {
  try {
    const file = deletedIdsPath();
    if (!fs.existsSync(file)) return new Set();
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    const ids = Array.isArray(raw?.ids) ? raw.ids : Array.isArray(raw) ? raw : [];
    return new Set(ids.map(String).filter(isValidCallId));
  } catch {
    return new Set();
  }
}

export function isPermanentlyDeleted(id: string): boolean {
  return readDeletedIds().has(id);
}

/** Tombstones are never trimmed — a deleted call must never come back. */
export function markPermanentlyDeleted(id: string): void {
  if (!isValidCallId(id)) return;
  const ids = readDeletedIds();
  ids.add(id);
  fs.mkdirSync(archiveRoot(), { recursive: true });
  fs.writeFileSync(
    deletedIdsPath(),
    JSON.stringify({ updatedAt: new Date().toISOString(), ids: [...ids] }, null, 2) + "\n"
  );
}

export function findArchivedCall(id: string): ArchivedCall | null {
  if (!isValidCallId(id) || isPermanentlyDeleted(id)) return null;
  return readArchiveIndex().calls.find((c) => c.id === id) || null;
}

/** Real (≥1 KB) audio on disk for this call id, preferring the index row's file. */
export function findArchiveAudioFile(id: string): LocalAudio | null {
  if (!isValidCallId(id) || isPermanentlyDeleted(id)) return null;
  const row = readArchiveIndex().calls.find((c) => c.id === id);
  if (row) {
    const hit = localAudioForRow(row);
    if (hit) return hit;
  }
  for (const ext of ["mp3", "wav", "ogg"]) {
    const hit = localAudioForRow({ id, recordingFile: `audio/${id}.${ext}` });
    if (hit) return hit;
  }
  return null;
}

export function archivedToVapiCall(row: ArchivedCall, opts: { verified?: boolean } = {}): VapiCall {
  const rel = normalizeRecordingFile(row.recordingFile);
  const url = rel ? `/call-archive/${rel}` : "";
  const verified = opts.verified ?? Boolean(localAudioForRow(row));

  return {
    id: row.id,
    type: row.type,
    status: row.status || "ended",
    endedReason: row.endedReason,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    createdAt: row.createdAt,
    cost: row.cost,
    customer: row.customer
      ? { number: row.customer.number, name: row.customer.name }
      : undefined,
    assistantId: row.assistantId,
    transcript: row.transcript,
    summary: row.summary,
    recordingUrl: url,
    artifact: {
      transcript: row.transcript,
    },
    demo:
      Boolean(row.demo) ||
      Boolean(row.permanentDemo) ||
      row.source === "demo-seed" ||
      row.id.startsWith("demo-"),
    source: row.source || "vapi-sync",
    archivedAt: row.archivedAt,
    displayName: row.displayName,
    archiveVerified: verified,
    archivePending: !verified,
  };
}

/** Strip control chars / markup, collapse whitespace, cap length. */
export function sanitizeDisplayName(input: unknown): string {
  if (typeof input !== "string") return "";
  return input
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[<>`"\\]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

/** Rename a recording label in the permanent archive (does not rename the audio file id). */
export function renameArchivedCall(id: string, displayName: string): ArchivedCall | null {
  const name = sanitizeDisplayName(displayName);
  if (!name || !isValidCallId(id)) return null;
  if (isPermanentlyDeleted(id)) return null;

  const index = readArchiveIndex();
  const idx = index.calls.findIndex((c) => c.id === id);
  if (idx < 0) return null;

  const prev = index.calls[idx];
  const next: ArchivedCall = {
    ...prev,
    displayName: name,
    customer: {
      ...(prev.customer || {}),
      name,
      number: prev.customer?.number,
    },
  };
  const calls = [...index.calls];
  calls[idx] = next;
  writeArchiveIndex({ updatedAt: new Date().toISOString(), calls });
  return next;
}

export function listArchivedAsVapiCalls(hidden?: Set<string>): VapiCall[] {
  const deleted = readDeletedIds();
  return readArchiveIndex()
    .calls.filter((c) => !hidden?.has(c.id) && !deleted.has(c.id))
    .filter((c) => Boolean(normalizeRecordingFile(c.recordingFile)))
    .map((c) => archivedToVapiCall(c));
}

export function upsertArchivedCall(row: ArchivedCall): void {
  if (!isValidCallId(row.id) || isPermanentlyDeleted(row.id)) return; // never resurrect deleted ids
  const index = readArchiveIndex();
  const without = index.calls.filter((c) => c.id !== row.id);
  without.unshift(row);
  writeArchiveIndex({ updatedAt: new Date().toISOString(), calls: without });
}

export function removeArchivedCall(id: string): boolean {
  if (!isValidCallId(id)) return false;
  const index = readArchiveIndex();
  const next = index.calls.filter((c) => c.id !== id);
  const removed = next.length !== index.calls.length;
  if (removed) {
    writeArchiveIndex({ updatedAt: new Date().toISOString(), calls: next });
  }
  for (const ext of ["mp3", "wav", "ogg", "webm"]) {
    const p = archiveAudioPath(id, ext);
    if (fs.existsSync(p)) {
      try {
        fs.unlinkSync(p);
      } catch {
        /* ignore */
      }
    }
  }
  return removed;
}

/** Merge archive + live. Archive row wins (metadata); badge comes from archiveVerified. */
export function mergeCallsPreferArchive(
  archived: VapiCall[],
  live: VapiCall[],
  deleted?: Set<string>
): VapiCall[] {
  const ban = deleted || readDeletedIds();
  const map = new Map<string, VapiCall>();
  for (const c of live) {
    if (!ban.has(c.id)) map.set(c.id, c);
  }
  for (const c of archived) {
    if (ban.has(c.id)) continue;
    const prev = map.get(c.id);
    // Keep the verified copy if one side already proved the audio exists
    if (prev && prev.archiveVerified && !c.archiveVerified) {
      map.set(c.id, { ...c, archiveVerified: true, archivePending: false });
    } else {
      map.set(c.id, c);
    }
  }
  return [...map.values()].sort((a, b) => {
    const ta = new Date(a.startedAt || a.createdAt || 0).getTime();
    const tb = new Date(b.startedAt || b.createdAt || 0).getTime();
    return tb - ta;
  });
}
