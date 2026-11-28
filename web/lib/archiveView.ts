import {
  archivedToVapiCall,
  findArchivedCall,
  isPermanentlyDeleted,
  localAudioForRow,
  readArchiveIndex,
  readDeletedIds,
  type ArchivedCall,
} from "@/lib/archive";
import { getRemoteArchive, remoteHasAudio, type RemoteArchive } from "@/lib/githubSync";
import type { VapiCall } from "@/lib/vapi";

/**
 * ONE tombstone rule for every route: hide cookie (this browser) + deployed deleted.json
 * + GitHub main deleted.json (cached ≤ GITHUB_ARCHIVE_CACHE_MS, 10 s by default).
 * A tombstoned id must never be listed, played, or fetched from VAPI.
 */
export async function isTombstoned(id: string, hidden?: Set<string>): Promise<boolean> {
  if (hidden?.has(id)) return true;
  if (isPermanentlyDeleted(id)) return true;
  const remote = await getRemoteArchive();
  return Boolean(remote?.deleted.has(id));
}

export type ArchiveView = {
  calls: VapiCall[];
  deleted: Set<string>;
  remote: RemoteArchive | null;
  updatedAt: string;
};

/**
 * Archive rows from the deployed bundle + GitHub main, each with archiveVerified =
 * row exists AND a ≥1 KB audio file exists (on disk here, or in GitHub's tree).
 */
export async function buildArchiveView(hidden: Set<string>): Promise<ArchiveView> {
  const remote = await getRemoteArchive();
  const deleted = new Set([...readDeletedIds(), ...(remote?.deleted ?? [])]);
  const local = readArchiveIndex();
  const rows = new Map<string, ArchivedCall>();
  for (const row of local.calls) rows.set(row.id, row);
  for (const row of remote?.index?.calls ?? []) {
    const prev = rows.get(row.id);
    // GitHub main is newer than the deployed bundle (renames etc.)
    rows.set(row.id, prev ? { ...prev, ...row } : (row as ArchivedCall));
  }
  const calls: VapiCall[] = [];
  for (const row of rows.values()) {
    if (hidden.has(row.id) || deleted.has(row.id)) continue;
    const verified = Boolean(localAudioForRow(row)) || remoteHasAudio(remote, row.recordingFile);
    const call = archivedToVapiCall(row, { verified });
    if (!local.calls.some((c) => c.id === row.id)) call.source = row.source || "github-archive";
    calls.push(call);
  }
  const updatedAt =
    [local.updatedAt, remote?.index?.updatedAt || ""].filter(Boolean).sort().pop() || local.updatedAt;
  return { calls, deleted, remote, updatedAt };
}

/** One archived row (local or GitHub) with verification, or null. */
export async function findVerifiedArchivedCall(id: string): Promise<{ row: ArchivedCall; call: VapiCall } | null> {
  const remote = await getRemoteArchive();
  if (remote?.deleted.has(id)) return null;
  const localRow = findArchivedCall(id);
  const remoteRow = remote?.index?.calls.find((c) => c.id === id) as ArchivedCall | undefined;
  const row = localRow && remoteRow ? { ...localRow, ...remoteRow } : localRow || remoteRow;
  if (!row) return null;
  const verified = Boolean(localAudioForRow(row)) || remoteHasAudio(remote, row.recordingFile);
  return { row, call: archivedToVapiCall(row, { verified }) };
}
