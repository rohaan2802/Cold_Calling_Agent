/**
 * Free forever archive: pull recordings from VAPI → web/public/call-archive/
 * Survives VAPI's ~14-day retention. Served (behind the login) from the deploy / GitHub.
 *
 * Guarantees:
 *  - A row is written to index.json ONLY after its audio file is fully downloaded,
 *    verified (≥1 KB + real audio magic bytes) and atomically renamed into place.
 *  - Existing rows whose audio is missing/stub are repaired (re-downloaded) when VAPI still has it.
 *  - Stub (<1 KB) and partial files are deleted; tombstoned ids lose their audio.
 *  - Non-MP3 downloads (e.g. VAPI's stereo WAV fallback) are transcoded to mono MP3 with ffmpeg;
 *    if ffmpeg is missing or fails, the ORIGINAL file is saved instead (audio is never lost).
 *  - manifest.json lists every audio file with size + sha256 (the workflow verifies it before push).
 *
 * Exit codes:
 *  0 = complete (unrecoverable VAPI 404/stubs/non-audio are skipped and do not fail the job)
 *  2 = a recoverable recording could not be saved (transient 5xx/network, or an archive row is missing audio)
 *  1 = fatal
 *
 * Failure reasons are always printed (id + HTTP/size/sniff/error). Signed URLs and tokens are never logged.
 *
 * Usage (from repo root):  node scripts/archive-recordings.js
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const https = require("https");
const { spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const WEB = path.join(ROOT, "web");
const ARCHIVE = process.env.ARCHIVE_ROOT
  ? path.resolve(process.env.ARCHIVE_ROOT)
  : path.join(WEB, "public", "call-archive");
const AUDIO_DIR = path.join(ARCHIVE, "audio");
const INDEX_FILE = path.join(ARCHIVE, "index.json");
const DELETED_FILE = path.join(ARCHIVE, "deleted.json");
const MANIFEST_FILE = path.join(ARCHIVE, "manifest.json");
const STATUS_FILE = process.env.ARCHIVE_STATUS_FILE || path.join(os.tmpdir(), "archive-status.json");

const MIN_AUDIO_BYTES = 1024;
const MAX_AUDIO_BYTES = 200 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUDIO_NAME_RE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|demo-[a-z0-9-]{1,43})\.(mp3|wav|ogg|webm)$/i;

function loadEnvFile(file) {
  const env = {};
  if (!fs.existsSync(file)) return env;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    env[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return env;
}

function getApiKey() {
  const root = loadEnvFile(path.join(ROOT, ".env"));
  const web = loadEnvFile(path.join(WEB, ".env.local"));
  const key = process.env.VAPI_API_KEY || web.VAPI_API_KEY || root.VAPI_API_KEY;
  if (!key || key.includes("your_")) {
    throw new Error("VAPI_API_KEY missing. Put it in root .env or web/.env.local (never commit it).");
  }
  return key.trim();
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function readDeletedIds() {
  const raw = readJson(DELETED_FILE, {});
  const ids = Array.isArray(raw?.ids) ? raw.ids : [];
  return new Set(ids.map(String));
}

function readIndex() {
  const raw = readJson(INDEX_FILE, null);
  return {
    updatedAt: raw?.updatedAt || new Date(0).toISOString(),
    calls: Array.isArray(raw?.calls) ? raw.calls.filter((c) => c && typeof c.id === "string") : [],
  };
}

function writeFileAtomic(file, content) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
}

const HTTP_TIMEOUT_MS = Math.max(5000, Number(process.env.ARCHIVE_HTTP_TIMEOUT_MS || 25000) || 25000);

function armTimeout(req, label) {
  req.setTimeout(HTTP_TIMEOUT_MS, () => req.destroy(new Error(`${label} timeout after ${HTTP_TIMEOUT_MS}ms`)));
}

function vapiGet(apiKey, urlPath) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      { hostname: "api.vapi.ai", path: urlPath, method: "GET", headers: { Authorization: `Bearer ${apiKey}` } },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf8");
          let data = null;
          try {
            data = body ? JSON.parse(body) : null;
          } catch {
            data = body;
          }
          resolve({ status: res.statusCode || 500, data });
        });
      }
    );
    armTimeout(req, "VAPI GET");
    req.on("error", reject);
    req.end();
  });
}

/** Real audio? (ID3 / MPEG frame sync / RIFF-WAVE / OggS / EBML) */
function sniffAudio(buf) {
  if (buf.length < 4) return null;
  if (buf.slice(0, 3).toString("latin1") === "ID3") return "mp3";
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return "mp3";
  if (buf.slice(0, 4).toString("latin1") === "RIFF" && buf.slice(8, 12).toString("latin1") === "WAVE") return "wav";
  if (buf.slice(0, 4).toString("latin1") === "OggS") return "ogg";
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return "webm";
  return null;
}

/** What does this buffer look like? Never returns the payload itself (no URL/body dump). */
function describeHead(buf) {
  if (!buf || buf.length < 4) return "empty";
  const kind = sniffAudio(buf);
  if (kind) return kind;
  const head = buf.slice(0, 80).toString("latin1").replace(/\0/g, "").trim().toLowerCase();
  if (!head) return "empty";
  if (head.startsWith("<!doctype") || head.startsWith("<html") || head.includes("<html")) return "html";
  if (head.startsWith("{") || head.startsWith("[")) return "json";
  if (head.startsWith("<?xml") || head.startsWith("<")) return "xml";
  return "none";
}

/** Inspect a file on disk: { ok, size, kind, sniffed } — ok = ≥1 KB and real audio (a 44-byte ID3 stub fails). */
function inspectAudio(file) {
  try {
    const st = fs.statSync(file);
    if (!st.isFile()) return { ok: false, size: 0, kind: null, sniffed: "empty" };
    const fd = fs.openSync(file, "r");
    const head = Buffer.alloc(Math.min(st.size, 4096));
    fs.readSync(fd, head, 0, head.length, 0);
    fs.closeSync(fd);
    let kind = sniffAudio(head);
    let sniffed = kind || describeHead(head);
    if (kind === "mp3" && head.slice(0, 3).toString("latin1") === "ID3") {
      // ID3 tag size (syncsafe) — the audio must actually follow the tag
      const tagSize = ((head[6] & 0x7f) << 21) | ((head[7] & 0x7f) << 14) | ((head[8] & 0x7f) << 7) | (head[9] & 0x7f);
      if (st.size - (10 + tagSize) < MIN_AUDIO_BYTES) {
        kind = null;
        sniffed = "mp3-stub";
      }
    }
    return { ok: Boolean(kind) && st.size >= MIN_AUDIO_BYTES, size: st.size, kind, sniffed };
  } catch {
    return { ok: false, size: 0, kind: null, sniffed: "empty" };
  }
}

/** Strip URLs, query tokens, and bearer/authorization values so they never reach the Actions log. */
function sanitizeReason(s) {
  return String(s || "")
    .replace(/https?:\/\/[^\s)\]]+/gi, "[url]")
    .replace(/(bearer\s+)[^\s,;]+/gi, "$1[redacted]")
    .replace(/(authorization:\s*)[^\s,;]+/gi, "$1[redacted]")
    .replace(/([?&](?:token|key|signature|sig|x-amz-credential|x-amz-signature|x-amz-security-token|password|secret)=)[^&\s]+/gi, "$1[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 400);
}

/** One attempt/error string → unrecoverable (404/410/stub/non-audio) or transient (5xx/network/timeout). */
function classifyOne(reason) {
  const msg = String(reason || "");
  if (/\bHTTP 404\b|\bHTTP 410\b/i.test(msg)) return "unrecoverable";
  const m = msg.match(/not valid audio \((\d+) bytes(?:, sniffed=([a-z0-9-]+))?\)/i);
  if (m) {
    const size = Number(m[1]);
    const sniffed = (m[2] || "").toLowerCase();
    // Any inspect rejection (tiny stub, ID3-only, html/json/xml, unknown bytes) is unrecoverable
    return "unrecoverable";
  }
  if (/not valid audio/i.test(msg)) return "unrecoverable";
  return "transient";
}

/** Combined "mono: …; artifact: …" reason: transient wins if any attempt looked recoverable. */
function classifyDownloadError(reason) {
  const list = String(reason || "")
    .split(/;\s*(?=mono:|artifact:)/)
    .map((p) => p.trim())
    .filter(Boolean);
  const classes = (list.length ? list : [String(reason || "")]).map(classifyOne);
  if (classes.some((c) => c === "transient")) return "transient";
  return "unrecoverable";
}

/** After intra-run retries, 404/stub/non-audio must not fail the job. Mutates `failures`. */
function settleFailures(failures) {
  const unrecoverable = new Map();
  for (const [id, reason] of [...failures.entries()]) {
    if (classifyDownloadError(reason) === "unrecoverable") {
      unrecoverable.set(id, reason);
      failures.delete(id);
    }
  }
  return unrecoverable;
}

/** Test-only overrides (unset in production). */
const hooks = { downloadToTemp: null, monoSignedUrl: null };

function logIdReasons(title, map, asError) {
  const log = asError ? console.error.bind(console) : console.log.bind(console);
  if (!map.size) return;
  log(`${title}: ${map.size}`);
  for (const [id, reason] of map) log(`  ${id}: ${sanitizeReason(reason)}`);
}

let tmpCounter = 0;

let ffmpegChecked = null;
function hasFfmpeg() {
  if (ffmpegChecked === null) {
    const r = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
    ffmpegChecked = !r.error && r.status === 0;
    if (!ffmpegChecked) console.warn("ffmpeg not available — non-MP3 recordings are saved as downloaded.");
  }
  return ffmpegChecked;
}

/** Transcode any audio file to mono MP3 (64 kbps). Returns true only if dest is a valid MP3. */
function transcodeToMp3(src, dest) {
  if (!hasFfmpeg()) return false;
  try {
    const r = spawnSync(
      "ffmpeg",
      ["-y", "-loglevel", "error", "-i", src, "-vn", "-ac", "1", "-ar", "24000", "-codec:a", "libmp3lame", "-b:a", "64k", "-f", "mp3", dest],
      { encoding: "utf8", timeout: 180000 }
    );
    if (r.error || r.status !== 0) return false;
    const info = inspectAudio(dest);
    return info.ok && info.kind === "mp3";
  } catch {
    return false;
  }
}

/** Download (no auth header — signed URLs only) to a unique temp file. Resolves temp path. */
function downloadToTemp(url, id, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (!/^https:\/\//i.test(url)) return reject(new Error("refusing non-https recording URL"));
    if (redirects > 5) return reject(new Error("too many redirects"));
    const req = https.get(url, { headers: { "User-Agent": "vantora-archive/2.0" } }, (res) => {
      const status = res.statusCode || 500;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        downloadToTemp(new URL(res.headers.location, url).toString(), id, redirects + 1).then(resolve, reject);
        return;
      }
      if (status >= 400) {
        res.resume();
        return reject(new Error(`download HTTP ${status}`));
      }
      const declared = Number(res.headers["content-length"] || 0);
      if (declared > MAX_AUDIO_BYTES) {
        res.resume();
        return reject(new Error("recording too large"));
      }
      const tmp = path.join(AUDIO_DIR, `.${id}.part-${process.pid}-${++tmpCounter}`);
      const file = fs.createWriteStream(tmp);
      let bytes = 0;
      let failed = false;
      const fail = (err) => {
        if (failed) return;
        failed = true;
        res.destroy();
        file.destroy();
        fs.rm(tmp, { force: true }, () => reject(err));
      };
      res.on("data", (c) => {
        bytes += c.length;
        if (bytes > MAX_AUDIO_BYTES) fail(new Error("recording too large"));
      });
      res.on("error", fail);
      res.on("aborted", () => fail(new Error("download aborted")));
      file.on("error", fail);
      file.on("finish", () => {
        if (failed) return;
        if (declared && bytes !== declared) return fail(new Error(`short download ${bytes}/${declared}`));
        resolve(tmp);
      });
      res.pipe(file);
    });
    armTimeout(req, "download");
    req.on("error", reject);
  });
}

/** VAPI mono-recording → 302 to a signed URL; follow WITHOUT our API key. */
function monoSignedUrl(apiKey, id) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: "api.vapi.ai",
        path: `/call/${encodeURIComponent(id)}/mono-recording`,
        method: "GET",
        headers: { Authorization: `Bearer ${apiKey}` },
      },
      (res) => {
        res.resume();
        const status = res.statusCode || 500;
        if (status >= 300 && status < 400 && res.headers.location) return resolve(res.headers.location);
        reject(new Error(`mono-recording HTTP ${status}`));
      }
    );
    armTimeout(req, "mono-recording");
    req.on("error", reject);
    req.end();
  });
}

function recordingCandidates(call) {
  const a = call.artifact || {};
  return [
    call.recordingUrl,
    a.recordingUrl,
    a.recording?.mono?.combinedUrl,
    a.stereoRecordingUrl,
    a.recording?.stereoUrl,
  ].filter((u, i, arr) => typeof u === "string" && /^https:\/\//i.test(u) && arr.indexOf(u) === i);
}

function hasRecording(call) {
  return recordingCandidates(call).length > 0;
}

function isPermanentDemo(id, row) {
  return String(id || "").startsWith("demo-") || Boolean(row?.demo) || Boolean(row?.permanentDemo) || row?.source === "demo-seed";
}

function audioPathFor(row) {
  const rel = String(row?.recordingFile || "").replace(/^\/+/, "").replace(/^call-archive\//, "");
  const name = rel.startsWith("audio/") ? rel.slice(6) : "";
  if (!AUDIO_NAME_RE.test(name)) return null;
  return path.join(AUDIO_DIR, name);
}

function rowHasAudio(row) {
  const p = audioPathFor(row);
  return Boolean(p) && inspectAudio(p).ok;
}

/** Download + verify + atomic rename. Returns { ext } or throws. */
async function fetchAudio(apiKey, call) {
  const attempts = [];
  const errors = [];
  try {
    const getMono = hooks.monoSignedUrl || monoSignedUrl;
    attempts.push({ label: "mono", url: await getMono(apiKey, call.id) });
  } catch (err) {
    errors.push(`mono: ${sanitizeReason(err.message || err)}`);
  }
  for (const url of recordingCandidates(call)) attempts.push({ label: "artifact", url });

  for (const { label, url } of attempts) {
    let tmp = null;
    try {
      const getDl = hooks.downloadToTemp || downloadToTemp;
      tmp = await getDl(url, call.id);
      let info = inspectAudio(tmp);
      if (!info.ok) throw new Error(`not valid audio (${info.size} bytes, sniffed=${info.sniffed || "none"})`);
      if (info.kind !== "mp3") {
        // Prefer MP3 everywhere; keep the original if the transcode is unavailable or fails
        const conv = path.join(AUDIO_DIR, `.${call.id}.part-${process.pid}-${++tmpCounter}-conv`);
        if (transcodeToMp3(tmp, conv)) {
          fs.rmSync(tmp, { force: true });
          tmp = conv;
          info = inspectAudio(conv);
          console.log(`Transcoded ${call.id} to MP3`);
        } else {
          fs.rmSync(conv, { force: true });
          console.warn(`Could not transcode ${call.id} (${info.kind}) to MP3 — saving the original.`);
        }
      }
      const dest = path.join(AUDIO_DIR, `${call.id}.${info.kind}`);
      // Remove other-extension copies so there is exactly one file per id
      for (const ext of ["mp3", "wav", "ogg", "webm"]) {
        const other = path.join(AUDIO_DIR, `${call.id}.${ext}`);
        if (other !== dest) fs.rmSync(other, { force: true });
      }
      fs.renameSync(tmp, dest);
      tmp = null;
      return { ext: info.kind, size: info.size };
    } catch (err) {
      errors.push(`${label}: ${sanitizeReason(err.message || err)}`);
    } finally {
      if (tmp) fs.rmSync(tmp, { force: true });
    }
  }
  throw new Error(errors.join("; ") || "no recording URL");
}

function buildRow(call, ext, prev) {
  const a = call.artifact || {};
  return {
    ...(prev || {}),
    id: call.id,
    type: call.type,
    status: call.status || "ended",
    endedReason: call.endedReason,
    startedAt: call.startedAt,
    endedAt: call.endedAt,
    createdAt: call.createdAt,
    cost: call.cost,
    customer: call.customer ? { number: call.customer.number, name: call.customer.name } : undefined,
    phoneNumberId: call.phoneNumberId,
    assistantId: call.assistantId,
    transcript: a.transcript || call.transcript || prev?.transcript || "",
    summary: call.analysis?.summary || call.summary || prev?.summary || "",
    recordingFile: `audio/${call.id}.${ext}`,
    archivedAt: prev?.archivedAt || new Date().toISOString(),
    source: prev?.source || "vapi-sync",
    ...(prev?.displayName ? { displayName: prev.displayName } : {}),
  };
}

/** Failures on calls older than this are "expired on VAPI", not a workflow failure. */
const FAIL_WINDOW_MS = Math.max(1, Number(process.env.ARCHIVE_FAIL_WINDOW_HOURS || 48) || 48) * 3600_000;
const expired = new Map(); // id → reason; older than FAIL_WINDOW_MS, not a job failure

const RETENTION_DAYS = Math.max(1, Number(process.env.ARCHIVE_RETENTION_DAYS || 16) || 16);
const HARD_MAX_PAGES = 50;

/** Page until older than VAPI retention (~16 days) or HARD_MAX_PAGES — no silent 10-page cap. */
async function fetchAllCalls(apiKey) {
  const maxPages = Math.min(HARD_MAX_PAGES, Math.max(1, Number(process.env.ARCHIVE_MAX_PAGES || HARD_MAX_PAGES) || HARD_MAX_PAGES));
  const cutoff = Date.now() - RETENTION_DAYS * 86400_000;
  const all = [];
  let createdAtLt;
  let truncated = false;
  for (let page = 0; page < maxPages; page++) {
    let qs = "limit=100";
    if (createdAtLt) qs += `&createdAtLt=${encodeURIComponent(createdAtLt)}`;
    const { status, data } = await vapiGet(apiKey, `/call?${qs}`);
    if (status >= 400) throw new Error(`VAPI list failed: HTTP ${status}`);
    const raw = Array.isArray(data) ? data : data?.results || [];
    if (!raw.length) break;
    all.push(...raw);
    const oldest = raw[raw.length - 1]?.createdAt;
    if (raw.length < 100 || !oldest || new Date(oldest).getTime() < cutoff) break;
    createdAtLt = oldest;
    if (page === maxPages - 1) truncated = true;
  }
  return { calls: all.filter((c) => c && UUID_RE.test(String(c.id || ""))), truncated };
}

function cleanupAudioDir(byId, deletedIds) {
  let removed = 0;
  for (const name of fs.readdirSync(AUDIO_DIR)) {
    const full = path.join(AUDIO_DIR, name);
    if (name.startsWith(".") && name.includes(".part-")) {
      fs.rmSync(full, { force: true });
      removed++;
      continue;
    }
    const m = AUDIO_NAME_RE.exec(name);
    if (!m) continue;
    const id = m[1];
    const row = byId.get(id);
    const stub = !inspectAudio(full).ok;
    const tombstoned = deletedIds.has(id);
    // Orphans are kept only when they are valid audio (so a later index fix can reuse them)
    if (tombstoned || (stub && !isPermanentDemo(id, row))) {
      fs.rmSync(full, { force: true });
      removed++;
    }
  }
  return removed;
}

/** One-time upgrade: rows still pointing at .wav/.ogg/.webm get a real MP3 (original removed only on success). */
function migrateRowsToMp3(byId, deletedIds) {
  let migrated = 0;
  for (const [id, row] of byId) {
    if (deletedIds.has(id)) continue;
    const src = audioPathFor(row);
    if (!src || /\.mp3$/i.test(src) || !inspectAudio(src).ok) continue;
    const base = path.basename(src).replace(/\.[^.]+$/, "");
    const dest = path.join(AUDIO_DIR, `${base}.mp3`);
    const conv = path.join(AUDIO_DIR, `.${base}.part-${process.pid}-${++tmpCounter}-mig`);
    if (!transcodeToMp3(src, conv)) {
      fs.rmSync(conv, { force: true });
      continue;
    }
    fs.renameSync(conv, dest);
    fs.rmSync(src, { force: true });
    byId.set(id, { ...row, recordingFile: `audio/${base}.mp3` });
    migrated += 1;
    console.log(`Migrated ${id} to MP3`);
  }
  return migrated;
}

function writeManifest() {
  const files = fs
    .readdirSync(AUDIO_DIR)
    .filter((n) => AUDIO_NAME_RE.test(n))
    .sort()
    .map((name) => {
      const buf = fs.readFileSync(path.join(AUDIO_DIR, name));
      return { file: `audio/${name}`, size: buf.length, sha256: crypto.createHash("sha256").update(buf).digest("hex") };
    });
  const prev = readJson(MANIFEST_FILE, null);
  if (prev && JSON.stringify(prev.files) === JSON.stringify(files)) return files;
  writeFileAtomic(MANIFEST_FILE, JSON.stringify({ updatedAt: new Date().toISOString(), files }, null, 2) + "\n");
  return files;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function parseRetryWaits() {
  return (process.env.ARCHIVE_RETRY_WAITS || "")
    .split(",")
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isFinite(n) && n > 0)
    .slice(0, 5);
}

async function syncOnce(apiKey, byId, deletedIds, fast, failures) {
  const { calls: live, truncated } = await fetchAllCalls(apiKey);
  console.log(`VAPI returned ${live.length} call(s)${truncated ? " (page cap hit — older calls not scanned)" : ""}.`);
  let added = 0;
  let repaired = 0;
  let pendingRecording = 0;

  for (const call of live) {
    if (deletedIds.has(call.id) || isPermanentDemo(call.id)) continue;
    const prev = byId.get(call.id);
    const complete = prev && rowHasAudio(prev);

    if (complete) {
      failures.delete(call.id);
      expired.delete(call.id);
      if (!fast) {
        byId.set(call.id, {
          ...prev,
          transcript: call.artifact?.transcript || call.transcript || prev.transcript,
          summary: call.analysis?.summary || call.summary || prev.summary,
          endedReason: call.endedReason || prev.endedReason,
          status: call.status || prev.status,
        });
      }
      continue;
    }
    if (call.status !== "ended") continue; // still in progress
    if (!hasRecording(call)) {
      pendingRecording += 1;
      continue;
    }
    try {
      const { ext } = await fetchAudio(apiKey, call);
      byId.set(call.id, buildRow(call, ext, prev));
      failures.delete(call.id);
      expired.delete(call.id);
      if (prev) repaired += 1;
      else added += 1;
      console.log(`${prev ? "Repaired" : "Archived"} ${call.id}`);
    } catch (err) {
      const reason = sanitizeReason(err.message || err);
      const endedMs = new Date(call.endedAt || call.updatedAt || call.createdAt || 0).getTime();
      if (Date.now() - endedMs > FAIL_WINDOW_MS) {
        // Older than the retry window — nothing useful left to recover this run
        expired.set(call.id, reason);
        failures.delete(call.id);
      } else {
        failures.set(call.id, reason);
      }
    }
  }
  return { added, repaired, pendingRecording, truncated };
}

async function main() {
  const apiKey = getApiKey();
  fs.mkdirSync(AUDIO_DIR, { recursive: true });

  const index = readIndex();
  const deletedIds = readDeletedIds();
  const byId = new Map(index.calls.filter((c) => !deletedIds.has(c.id)).map((c) => [c.id, c]));
  const fast = process.env.ARCHIVE_FAST === "1";
  const failures = new Map();

  console.log(`Archive has ${byId.size} call(s). Fetching VAPI… fast=${fast ? "yes" : "no"}`);

  let added = 0;
  let repaired = 0;
  let round = await syncOnce(apiKey, byId, deletedIds, fast, failures);
  added += round.added;
  repaired += round.repaired;
  for (const waitSec of parseRetryWaits()) {
    if (round.pendingRecording === 0 && failures.size === 0) break;
    console.log(`Waiting ${waitSec}s for VAPI recordings to finalize (pending≈${round.pendingRecording}, failed=${failures.size})…`);
    await sleep(waitSec * 1000);
    round = await syncOnce(apiKey, byId, deletedIds, fast, failures);
    added += round.added;
    repaired += round.repaired;
  }

  // After intra-run retries: 404 / empty stub / non-audio are unrecoverable (job stays green).
  // Transient 5xx / network / timeout stay in `failures` and fail the job (exit 2) within the 48h window.
  const unrecoverable = settleFailures(failures);

  migrateRowsToMp3(byId, deletedIds);
  const removedFiles = cleanupAudioDir(byId, deletedIds);

  const calls = [...byId.values()].sort(
    (a, b) => new Date(b.createdAt || b.startedAt || 0).getTime() - new Date(a.createdAt || a.startedAt || 0).getTime()
  );
  const sig = (list) => JSON.stringify(list);
  if (sig(index.calls) !== sig(calls) || !fs.existsSync(INDEX_FILE)) {
    writeFileAtomic(INDEX_FILE, JSON.stringify({ updatedAt: new Date().toISOString(), calls }, null, 2));
    console.log("Index updated.");
  } else {
    console.log("No index changes.");
  }
  const manifest = writeManifest();

  // Every non-demo row must have verified audio
  const missingAudio = calls.filter((c) => !isPermanentDemo(c.id, c) && !rowHasAudio(c)).map((c) => c.id);
  const status = {
    finishedAt: new Date().toISOString(),
    added,
    repaired,
    removedFiles,
    totalRows: calls.length,
    audioFiles: manifest.length,
    missingAudio,
    downloadFailures: [...failures.entries()].map(([id, reason]) => ({ id, reason: sanitizeReason(reason) })),
    expiredOnVapi: [...expired.keys()],
    unrecoverableOnVapi: [...unrecoverable.keys()],
    unrecoverableDetails: [...unrecoverable.entries()].map(([id, reason]) => ({ id, reason: sanitizeReason(reason) })),
    pendingRecording: round.pendingRecording,
    scanTruncated: round.truncated,
  };
  try {
    fs.writeFileSync(STATUS_FILE, JSON.stringify(status, null, 2));
  } catch {
    /* optional */
  }
  console.log(`\nDone. added=${added} repaired=${repaired} removedFiles=${removedFiles} rows=${calls.length} audio=${manifest.length}`);
  if (missingAudio.length) console.error(`Rows without audio (existing archive row is missing its file): ${missingAudio.join(", ")}`);
  logIdReasons("Expired on VAPI (older than the retry window; cannot be recovered; job stays green)", expired, false);
  logIdReasons("Unrecoverable on VAPI after retries (HTTP 404/410, empty/tiny stub, or non-audio; job stays green)", unrecoverable, false);
  logIdReasons("Recoverable download failures (transient 5xx/network/timeout; will fail the job and retry later)", failures, true);
  // Exit 2 only for transient/recoverable failures or a broken existing archive row — not for 404/stubs.
  process.exitCode = missingAudio.length || failures.size ? 2 : 0;
}

if (require.main === module) {
  main().catch((err) => {
    console.error(sanitizeReason(err.message || err));
    process.exit(1);
  });
}

module.exports = {
  MIN_AUDIO_BYTES,
  sniffAudio,
  describeHead,
  inspectAudio,
  sanitizeReason,
  classifyDownloadError,
  settleFailures,
  fetchAudio,
  hooks,
};
