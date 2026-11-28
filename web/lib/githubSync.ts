/**
 * GitHub archive access (server only).
 * - Reads are cached ~10 s (commit sha ETag → 304s are free; tree/blobs only refetched on change),
 *   so a delete made on one server instance is seen by the others within seconds.
 * - Writes (rename/delete) are ONE atomic commit via the Git Data API, retried on races.
 * Needs GITHUB_TOKEN (contents: read/write) + GITHUB_REPO=owner/name.
 */
import { isValidCallId } from "@/lib/ids";
import { MIN_AUDIO_BYTES, normalizeRecordingFile, sanitizeDisplayName } from "@/lib/archive";

const ARCHIVE_DIR = "web/public/call-archive";
const BRANCH = "main";

function repoParts(): { owner: string; repo: string } | null {
  const fromVercel =
    process.env.VERCEL_GIT_REPO_OWNER && process.env.VERCEL_GIT_REPO_SLUG
      ? `${process.env.VERCEL_GIT_REPO_OWNER}/${process.env.VERCEL_GIT_REPO_SLUG}`
      : "";
  const raw = process.env.GITHUB_REPO || process.env.GITHUB_REPOSITORY || fromVercel || "";
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(raw)) return null;
  const [owner, repo] = raw.split("/");
  return { owner, repo };
}

function token(): string | null {
  return process.env.ARCHIVE_GITHUB_TOKEN || process.env.GITHUB_TOKEN || process.env.GH_TOKEN || null;
}

async function gh(path: string, init: RequestInit = {}): Promise<Response> {
  const t = token();
  if (!t) throw new Error("GitHub sync is not configured.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${t}`);
  if (!headers.has("Accept")) headers.set("Accept", "application/vnd.github+json");
  headers.set("X-GitHub-Api-Version", "2022-11-28");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(`https://api.github.com${path}`, { ...init, headers, cache: "no-store" });
}

export function githubSyncConfigured(): boolean {
  return Boolean(token() && repoParts());
}

export type GitHubArchiveRow = {
  id: string;
  type?: string;
  status?: string;
  endedReason?: string;
  startedAt?: string;
  endedAt?: string;
  createdAt?: string;
  cost?: number;
  customer?: { number?: string; name?: string };
  assistantId?: string;
  transcript?: string;
  summary?: string;
  recordingFile: string;
  archivedAt: string;
  source?: string;
  demo?: boolean;
  permanentDemo?: boolean;
  displayName?: string;
};

type TreeEntry = { path: string; type: string; sha: string; size?: number };

export type RemoteArchive = {
  commitSha: string;
  /** "audio/<file>" → size in bytes */
  audio: Map<string, number>;
  index: { updatedAt: string; calls: GitHubArchiveRow[] } | null;
  deleted: Set<string>;
  fetchedAt: number;
};

const TTL_MS = Math.max(2_000, Number(process.env.GITHUB_ARCHIVE_CACHE_MS || 10_000) || 10_000);
let cache: RemoteArchive | null = null;
let commitEtag = "";
let indexBlobSha = "";
let deletedBlobSha = "";
let inflight: Promise<RemoteArchive | null> | null = null;

async function readBlob(owner: string, repo: string, sha: string): Promise<string | null> {
  const res = await gh(`/repos/${owner}/${repo}/git/blobs/${sha}`, {
    headers: { Accept: "application/vnd.github.raw+json" },
  });
  if (!res.ok) return null;
  return res.text();
}

async function refreshRemote(): Promise<RemoteArchive | null> {
  const parts = repoParts();
  if (!parts || !token()) return null;
  const { owner, repo } = parts;

  // 1) Commit sha of main (ETag → 304 costs no rate limit)
  const headRes = await gh(`/repos/${owner}/${repo}/commits/${BRANCH}`, {
    headers: {
      Accept: "application/vnd.github.sha",
      ...(commitEtag && cache ? { "If-None-Match": commitEtag } : {}),
    },
  });
  if (headRes.status === 304 && cache) {
    cache.fetchedAt = Date.now();
    return cache;
  }
  if (!headRes.ok) return cache; // keep last good snapshot
  const commitSha = (await headRes.text()).trim();
  commitEtag = headRes.headers.get("etag") || "";
  if (cache && cache.commitSha === commitSha) {
    cache.fetchedAt = Date.now();
    return cache;
  }

  // 2) One recursive tree for the archive folder at that exact commit
  const treeRes = await gh(`/repos/${owner}/${repo}/git/trees/${commitSha}:${ARCHIVE_DIR}?recursive=1`);
  if (!treeRes.ok) return cache;
  const tree = (await treeRes.json()) as { tree?: TreeEntry[] };
  const audio = new Map<string, number>();
  let indexSha = "";
  let delSha = "";
  for (const e of tree.tree || []) {
    if (e.type !== "blob") continue;
    if (e.path === "index.json") indexSha = e.sha;
    else if (e.path === "deleted.json") delSha = e.sha;
    else if (e.path.startsWith("audio/")) audio.set(e.path, Number(e.size || 0));
  }

  // 3) Blobs only when they changed (no 1 MB contents-API limit)
  let index = cache?.index ?? null;
  if (indexSha && indexSha !== indexBlobSha) {
    const txt = await readBlob(owner, repo, indexSha);
    if (txt) {
      try {
        const parsed = JSON.parse(txt) as { updatedAt?: string; calls?: GitHubArchiveRow[] };
        index = {
          updatedAt: String(parsed.updatedAt || ""),
          calls: Array.isArray(parsed.calls) ? parsed.calls.filter((c) => c && isValidCallId(c.id)) : [],
        };
        indexBlobSha = indexSha;
      } catch {
        /* keep previous */
      }
    }
  }
  let deleted = cache?.deleted ?? new Set<string>();
  if (delSha && delSha !== deletedBlobSha) {
    const txt = await readBlob(owner, repo, delSha);
    if (txt) {
      try {
        const parsed = JSON.parse(txt) as { ids?: unknown[] };
        deleted = new Set((parsed.ids || []).map(String).filter(isValidCallId));
        deletedBlobSha = delSha;
      } catch {
        /* keep previous */
      }
    }
  }

  cache = { commitSha, audio, index, deleted, fetchedAt: Date.now() };
  return cache;
}

/** Cached snapshot of GitHub main's archive (≤ 1 cheap conditional request per TTL per instance). */
export async function getRemoteArchive(force = false): Promise<RemoteArchive | null> {
  if (!githubSyncConfigured()) return null;
  if (!force && cache && Date.now() - cache.fetchedAt < TTL_MS) return cache;
  if (inflight) return inflight;
  inflight = refreshRemote()
    .catch(() => cache)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** True when GitHub main holds a real (≥1 KB) audio file for this recordingFile. */
export function remoteHasAudio(remote: RemoteArchive | null, recordingFile: string | undefined): boolean {
  if (!remote) return false;
  const rel = normalizeRecordingFile(recordingFile);
  if (!rel) return false;
  return (remote.audio.get(rel) || 0) >= MIN_AUDIO_BYTES;
}

/** Back-compat helper used by list/detail routes. */
export async function fetchArchiveIndexFromGitHub(): Promise<{ updatedAt: string; calls: GitHubArchiveRow[] } | null> {
  const remote = await getRemoteArchive();
  return remote?.index ?? null;
}

/**
 * Stream an archived audio file from GitHub at the cached commit (immutable URL,
 * so no stale CDN 404s). Range is passed through.
 */
export async function fetchArchiveAudioFromGitHub(
  recordingFile: string,
  range: string | null
): Promise<Response | null> {
  const parts = repoParts();
  const t = token();
  const remote = await getRemoteArchive();
  if (!parts || !t || !remote || !remoteHasAudio(remote, recordingFile)) return null;
  const rel = normalizeRecordingFile(recordingFile);
  if (!rel) return null;
  const url = `https://raw.githubusercontent.com/${parts.owner}/${parts.repo}/${remote.commitSha}/${ARCHIVE_DIR}/${rel}`;
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${t}`, ...(range ? { Range: range } : {}) },
      cache: "no-store",
    });
    if (!(res.ok || res.status === 206) || !res.body) return null;
    return res;
  } catch {
    return null;
  }
}

/** Ask Actions to pull new VAPI recordings into call-archive (workflow has a concurrency group). */
export async function triggerArchiveWorkflow(reason = "end-of-call"): Promise<{ ok: boolean; detail: string }> {
  const parts = repoParts();
  if (!parts || !token()) return { ok: false, detail: "GitHub sync is not configured." };
  const res = await gh(`/repos/${parts.owner}/${parts.repo}/dispatches`, {
    method: "POST",
    body: JSON.stringify({
      event_type: "archive-recordings",
      client_payload: { reason: reason.slice(0, 80), at: new Date().toISOString() },
    }),
  });
  if (res.status === 204 || res.ok) return { ok: true, detail: "repository_dispatch sent" };
  return { ok: false, detail: `GitHub returned ${res.status}` };
}

type FileChange = { path: string; content: string } | { path: string; delete: true };

/**
 * One atomic commit on main. `build` receives readers for the base commit and returns
 * the changes; on a race (ref moved) it is re-run against the new head (max 4 tries).
 */
async function atomicCommit(
  message: string,
  build: (read: (p: string) => Promise<string | null>, exists: (p: string) => boolean) => Promise<FileChange[] | { error: string }>
): Promise<{ ok: boolean; detail: string }> {
  const parts = repoParts();
  if (!parts || !token()) return { ok: false, detail: "GitHub sync is not configured." };
  const { owner, repo } = parts;

  for (let attempt = 0; attempt < 4; attempt++) {
    const refRes = await gh(`/repos/${owner}/${repo}/git/ref/heads/${BRANCH}`);
    if (!refRes.ok) return { ok: false, detail: `GitHub ref read failed (${refRes.status})` };
    const headSha = ((await refRes.json()) as { object: { sha: string } }).object.sha;
    const commitRes = await gh(`/repos/${owner}/${repo}/git/commits/${headSha}`);
    if (!commitRes.ok) return { ok: false, detail: `GitHub commit read failed (${commitRes.status})` };
    const baseTree = ((await commitRes.json()) as { tree: { sha: string } }).tree.sha;

    const treeRes = await gh(`/repos/${owner}/${repo}/git/trees/${headSha}:${ARCHIVE_DIR}?recursive=1`);
    const entries = treeRes.ok ? (((await treeRes.json()) as { tree?: TreeEntry[] }).tree || []) : [];
    const byPath = new Map(entries.filter((e) => e.type === "blob").map((e) => [`${ARCHIVE_DIR}/${e.path}`, e.sha]));
    const read = async (p: string) => {
      const sha = byPath.get(p);
      return sha ? readBlob(owner, repo, sha) : null;
    };
    const exists = (p: string) => byPath.has(p);

    const changes = await build(read, exists);
    if (!Array.isArray(changes)) return { ok: false, detail: changes.error };
    if (!changes.length) return { ok: true, detail: "nothing to change" };

    const tree = changes.map((c) =>
      "delete" in c
        ? { path: c.path, mode: "100644", type: "blob", sha: null }
        : { path: c.path, mode: "100644", type: "blob", content: c.content }
    );
    const newTreeRes = await gh(`/repos/${owner}/${repo}/git/trees`, {
      method: "POST",
      body: JSON.stringify({ base_tree: baseTree, tree }),
    });
    if (!newTreeRes.ok) return { ok: false, detail: `GitHub tree write failed (${newTreeRes.status})` };
    const newTree = ((await newTreeRes.json()) as { sha: string }).sha;
    const newCommitRes = await gh(`/repos/${owner}/${repo}/git/commits`, {
      method: "POST",
      body: JSON.stringify({ message, tree: newTree, parents: [headSha] }),
    });
    if (!newCommitRes.ok) return { ok: false, detail: `GitHub commit write failed (${newCommitRes.status})` };
    const newCommit = ((await newCommitRes.json()) as { sha: string }).sha;
    const upd = await gh(`/repos/${owner}/${repo}/git/refs/heads/${BRANCH}`, {
      method: "PATCH",
      body: JSON.stringify({ sha: newCommit, force: false }),
    });
    if (upd.ok) {
      cache = null; // next read sees the new commit
      return { ok: true, detail: "GitHub archive updated (Vercel will redeploy)" };
    }
    if (upd.status !== 422 && upd.status !== 409) {
      return { ok: false, detail: `GitHub ref update failed (${upd.status})` };
    }
    await new Promise((r) => setTimeout(r, 400 * (attempt + 1))); // raced with the Action — retry on new head
  }
  return { ok: false, detail: "GitHub was busy (concurrent archive run). Try again in a minute." };
}

function parseIndex(txt: string | null): { updatedAt?: string; calls: GitHubArchiveRow[] } | null {
  if (!txt) return null;
  try {
    const parsed = JSON.parse(txt);
    return { updatedAt: parsed?.updatedAt, calls: Array.isArray(parsed?.calls) ? parsed.calls : [] };
  } catch {
    return null;
  }
}

/** Rename a call label in the GitHub archive (one commit). */
export async function pushCallRenameToGitHub(
  callId: string,
  displayName: string
): Promise<{ ok: boolean; detail: string; row?: GitHubArchiveRow }> {
  const name = sanitizeDisplayName(displayName);
  if (!name) return { ok: false, detail: "Enter a name for this recording." };
  if (!isValidCallId(callId)) return { ok: false, detail: "Invalid call id." };
  let row: GitHubArchiveRow | undefined;
  const result = await atomicCommit(`chore: rename call ${callId} in archive`, async (read) => {
    const index = parseIndex(await read(`${ARCHIVE_DIR}/index.json`));
    if (!index) return { error: "Archive index not found on GitHub." };
    const idx = index.calls.findIndex((c) => c?.id === callId);
    if (idx < 0) return { error: "This call is not in the permanent archive yet. Pull recordings first." };
    const prev = index.calls[idx];
    row = { ...prev, displayName: name, customer: { ...(prev.customer || {}), name, number: prev.customer?.number } };
    const calls = [...index.calls];
    calls[idx] = row;
    return [
      {
        path: `${ARCHIVE_DIR}/index.json`,
        content: JSON.stringify({ updatedAt: new Date().toISOString(), calls }, null, 2) + "\n",
      },
    ];
  });
  return { ...result, row: result.ok ? row : undefined };
}

/** Permanently delete a call on GitHub: tombstone + index row + audio + manifest entry, in ONE commit. */
export async function pushCallDeleteToGitHub(callId: string): Promise<{ ok: boolean; detail: string }> {
  if (!isValidCallId(callId)) return { ok: false, detail: "Invalid call id." };
  return atomicCommit(`chore: permanently delete call ${callId} from archive`, async (read, exists) => {
    const changes: FileChange[] = [];
    let ids: string[] = [];
    try {
      const parsed = JSON.parse((await read(`${ARCHIVE_DIR}/deleted.json`)) || "{}");
      ids = Array.isArray(parsed?.ids) ? parsed.ids.map(String).filter(isValidCallId) : [];
    } catch {
      ids = [];
    }
    if (!ids.includes(callId)) {
      ids.push(callId);
      // Tombstones are never trimmed — deleted calls must never come back
      changes.push({
        path: `${ARCHIVE_DIR}/deleted.json`,
        content: JSON.stringify({ updatedAt: new Date().toISOString(), ids }, null, 2) + "\n",
      });
    }
    const index = parseIndex(await read(`${ARCHIVE_DIR}/index.json`));
    if (index && index.calls.some((c) => c?.id === callId)) {
      changes.push({
        path: `${ARCHIVE_DIR}/index.json`,
        content:
          JSON.stringify(
            { updatedAt: new Date().toISOString(), calls: index.calls.filter((c) => c?.id !== callId) },
            null,
            2
          ) + "\n",
      });
    }
    for (const ext of ["mp3", "wav", "ogg", "webm"]) {
      const p = `${ARCHIVE_DIR}/audio/${callId}.${ext}`;
      if (exists(p)) changes.push({ path: p, delete: true });
    }
    // Keep manifest.json consistent with the audio folder (same commit)
    try {
      const manifest = JSON.parse((await read(`${ARCHIVE_DIR}/manifest.json`)) || "null") as {
        updatedAt?: string;
        files?: { file?: string }[];
      } | null;
      if (manifest && Array.isArray(manifest.files)) {
        const files = manifest.files.filter((f) => !(typeof f?.file === "string" && f.file.startsWith(`audio/${callId}.`)));
        if (files.length !== manifest.files.length) {
          changes.push({
            path: `${ARCHIVE_DIR}/manifest.json`,
            content: JSON.stringify({ ...manifest, updatedAt: new Date().toISOString(), files }, null, 2) + "\n",
          });
        }
      }
    } catch {
      /* unreadable manifest — the next archive run rewrites it */
    }
    return changes;
  });
}
