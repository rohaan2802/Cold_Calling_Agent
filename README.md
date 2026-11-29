<div align="center">

# Cold_Calling_Agent

**Vantora · Alex — production-style AI cold-calling voice agent with browser calls, US outbound dialer, English/Urdu lock, recordings, and a free permanent archive.**

[![Next.js](https://img.shields.io/badge/Next.js-15-black?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://github.com/rohaan2802/Cold_Calling_Agent/tree/main/web)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://github.com/rohaan2802/Cold_Calling_Agent/tree/main/web)
[![VAPI](https://img.shields.io/badge/Voice-VAPI-0f766e?style=for-the-badge)](https://github.com/rohaan2802/Cold_Calling_Agent)
[![Groq](https://img.shields.io/badge/LLM-Groq%20GPT--OSS%20120B-f55036?style=for-the-badge)](https://github.com/rohaan2802/Cold_Calling_Agent)
[![Deepgram](https://img.shields.io/badge/STT-Deepgram%20Nova--3-13ef93?style=for-the-badge&logoColor=black)](https://github.com/rohaan2802/Cold_Calling_Agent)
[![Vercel](https://img.shields.io/badge/Deploy-Vercel-000?style=for-the-badge&logo=vercel)](https://web-rouge-xi-23.vercel.app)
[![GitHub Actions](https://img.shields.io/badge/CI-Archive%20Workflow-2088FF?style=for-the-badge&logo=githubactions&logoColor=white)](https://github.com/rohaan2802/Cold_Calling_Agent/tree/main/.github/workflows)
[![Pages](https://img.shields.io/badge/Pages-Case%20study-222?style=for-the-badge&logo=githubpages)](https://rohaan2802.github.io/Cold_Calling_Agent/)
[![License](https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge)](LICENSE)
[![Live Demo](https://img.shields.io/badge/Live-Open%20Demo-0ea5e9?style=for-the-badge&logo=googlechrome&logoColor=white)](https://web-rouge-xi-23.vercel.app)

</div>

---

## Live Links

| What | Link |
|------|------|
| Repository | [https://github.com/rohaan2802/Cold_Calling_Agent](https://github.com/rohaan2802/Cold_Calling_Agent) |
| Website (GitHub Pages) | [https://rohaan2802.github.io/Cold_Calling_Agent/](https://rohaan2802.github.io/Cold_Calling_Agent/) |
| Live product demo (Vercel) | [https://web-rouge-xi-23.vercel.app](https://web-rouge-xi-23.vercel.app) |

---

## Table of Contents

1. [Live Links](#live-links)
2. [Overview](#overview)
3. [Features](#features)
4. [What's Inside](#whats-inside)
5. [Project Breakdown](#project-breakdown)
6. [Tech Stack](#tech-stack)
7. [Architecture](#architecture)
8. [API Reference](#api-reference)
9. [Call History Badges](#call-history-badges)
10. [Folder Structure](#folder-structure)
11. [Environment Variables](#environment-variables)
12. [Login lock](#login-lock)
13. [Lockout](#lockout)
14. [Archive workflow](#archive-workflow)
15. [Setup](#setup)
16. [Demo Walkthrough](#demo-walkthrough)
17. [Inputs, Methods, Outputs](#inputs-methods-outputs)
18. [Testing Checklist](#testing-checklist)
19. [Results](#results)
20. [Screenshots](#screenshots)
21. [Limitations](#limitations)
22. [Troubleshooting](#troubleshooting)
23. [License](#license)
24. [About the Author](#about-the-author)

---

## Overview

**Cold_Calling_Agent** is an end-to-end outbound voice sales demo branded **Vantora** with agent **Alex**. Recruiters can review:

1. **Live product** on Vercel (real mic / optional phone calls)
2. **Source code** under `web/` (Next.js 16 App Router)
3. **Case study site** on GitHub Pages (this README’s companion gallery)

The stack demonstrates production patterns used in modern voice AI: real-time orchestration (VAPI), cloud STT (Deepgram), fast LLM inference (Groq), neural TTS (Elliot), hybrid call history, and a free permanent recording archive that survives provider retention limits.

Related docs:

- [`docs/FEATURES.md`](docs/FEATURES.md) — feature-by-feature product notes
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — surfaces, APIs, deploy topology
- [`docs/ASSESSMENT_DETAILED.md`](docs/ASSESSMENT_DETAILED.md) — longer assessment write-up
- [`web/README.md`](web/README.md) — app-only quick map

---

## Features

| Feature | Detail |
|---------|--------|
| Browser Call Agent | Mic session, no phone required for demos |
| English / Urdu lock | Chosen before start; locked for entire call |
| Natural turn-taking | Deepgram endpointing + LiveKit-style EN plan |
| Urdu mute recovery | Soft `say` rescue if Elliot stalls |
| Outbound US dialer | `POST /api/outbound` with E.164 validation |
| Hybrid Call History | `(A)` archived, `(P)` archiving, `(V)` live VAPI — legend on the page |
| Hard Refresh | Reloads data without blanking the UI |
| Recordings + transcripts | Detail page player + text when available |
| Rename / delete on Vercel | GitHub Contents API via `githubSync.ts` |
| Permanent archive | Webhook + Pull + daily cron → verified GitHub commit → Vercel |
| Portfolio Pages | Light/dark, gallery, 24 figures matching README |

---

## What's Inside

| Section | Path | Contents |
|---------|------|----------|
| Web product | [`web/`](web/) | Next.js 16 UI, API routes, prompts, archive assets |
| Call Agent | [`web/components/TalkToAgent.tsx`](web/components/TalkToAgent.tsx) | Browser voice + language overrides |
| Outbound UI | [`web/components/OutboundDialer.tsx`](web/components/OutboundDialer.tsx) | Phone form + dial actions |
| History | [`web/components/CallHistory.tsx`](web/components/CallHistory.tsx) | Hybrid `(A)` / `(P)` / `(V)` list, on-page legend, hard refresh |
| Detail | [`web/components/CallDetail.tsx`](web/components/CallDetail.tsx) | Player, rename, delete |
| Prompts | [`englishSystemPrompt.ts`](web/lib/englishSystemPrompt.ts) · [`urduSystemPrompt.ts`](web/lib/urduSystemPrompt.ts) | Alex sales + lock rules |
| Speech | [`web/lib/speechConfig.ts`](web/lib/speechConfig.ts) | Deepgram / turn-taking / voice speed |
| Archive ops | [`githubSync.ts`](web/lib/githubSync.ts) · [`.github/workflows/`](.github/workflows/) | Rename/delete + cron/webhook sync |
| Docs | [`docs/`](docs/) | Features, architecture, assessment |
| Pages site | [`index.html`](index.html) · [`assets/`](assets/) | Recruiter gallery (same 24 figures) |

---

## Project Breakdown

| Area | What shipped |
|------|----------------|
| Call Agent | EN/UR lock, natural turn-taking, Urdu mute recovery |
| Outbound | `POST /api/outbound` with US phone validation |
| History | Newest-first, filters, CSV export, Refresh without blink |
| Detail | Recording player, transcript, rename/delete (GitHub-backed on Vercel) |
| Archive | Webhook + Pull + daily cron → verified GitHub commit → Vercel `(A)` badges |
| Ops | Env separation (public vs secret), Actions, Vercel root = `web` |
| Portfolio | README + Pages site + 24 code/output figures |

---

## Tech Stack

| Layer | Choice | Why it matters |
|-------|--------|----------------|
| UI / API | Next.js 16 (App Router) + TypeScript | Single deployable product on Vercel |
| Voice orchestration | VAPI | Web + phone assistants, webhooks |
| STT | Deepgram Nova-3 | Low-latency transcription |
| LLM | Groq GPT-OSS 120B | Fast replies for natural conversation |
| TTS | VAPI Elliot V2 | Human-like English; Roman Urdu for UR mode |
| Hosting | Vercel (product) + GitHub Pages (case study) | Split demo vs portfolio |
| Archive | GitHub Actions + Contents API | Free permanence after VAPI expiry |

---

## Architecture

**Voice path:** Browser/Phone → VAPI → Deepgram STT → Groq GPT-OSS 120B → Elliot TTS.

**Ops path:** end-of-call webhook → GitHub Action → `web/public/call-archive/` → Vercel redeploy.

```
web/
├── app/page.tsx · calls/ · api/outbound · api/webhook · api/calls · api/archive/sync
├── components/TalkToAgent · OutboundDialer · CallHistory · CallDetail
└── lib/speechConfig · englishSystemPrompt · urduSystemPrompt · githubSync · archive
```

Full write-up: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## API Reference

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/calls` | Hybrid history (`?hard=1` = no-cache refresh) |
| `GET` | `/api/calls/[id]` | Metadata + transcript fields |
| `PATCH` / `DELETE` | `/api/calls/[id]` | Rename / delete (GitHub-backed on Vercel) |
| `GET` | `/api/calls/[id]/recording` | Audio stream |
| `POST` | `/api/outbound` | Start outbound US call |
| `POST` | `/api/webhook` | VAPI end-of-call → archive dispatch (requires `X-Vapi-Secret`) |
| `POST` / `GET` | `/api/archive/sync` | Manual Pull / archive status |
| `POST` | `/api/auth/login` · `/api/auth/logout` | Sign in / sign out |

**Login lock:** every page redirects to `/login` and every API returns `401` without a valid
signed session cookie (HttpOnly, Secure, SameSite=Lax, 12 h). Only `/login`, the login API,
static assets and the VAPI webhook (shared-secret header) are reachable signed-out.
Credentials live only in Vercel env vars (`ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` as scrypt,
`SESSION_SECRET`) — if any is missing, nobody can sign in. Failed logins are rate-limited (10 requests per minute per IP) and locked out for 15 minutes after 5 failed tries; 30 failures across all visitors in 15 minutes pauses sign-in for everyone for 5 minutes. These windows are fixed from the first attempt.

---

## Call History Badges

These badges appear next to every call in **Call History** and on the **call detail** page (with a legend and hover tooltips). They answer one question: *where is this recording stored right now?*

VAPI only keeps audio for about **14 days**. This app copies finished calls into a permanent GitHub archive (`web/public/call-archive/`) so they still play after that window. A badge flips to `(A)` only when **both** the index row and a real audio file (at least 1 KB, with valid audio bytes) are on GitHub `main` — a row alone is not enough.

| Badge | What it shows | Why it exists |
|-------|----------------|---------------|
| `(A)` Archive | The history row **and** a verified audio file (≥1 KB of real audio) are both on GitHub. Playback is permanent. | So the recording still plays after VAPI’s retention ends. |
| `(P)` Archiving | The call is already listed in the archive, but the audio file is not on GitHub yet (still uploading, or only a tiny stub was saved). Playback still comes from VAPI. | A short in-between state after Pull / the webhook, before the file lands. Should become `(A)` in about 1–3 minutes. |
| `(V)` Live VAPI | The call exists only on VAPI so far. It has not been copied into the archive. | Lets you see and play a brand-new call immediately. Press **Pull latest recordings**, or wait for the end-of-call webhook or the daily archive job — otherwise the audio can expire after ~14 days. |

Default history mode is hybrid (`HISTORY_INCLUDE_VAPI=1`): live VAPI rows appear alongside the archive. Set it to `0` for archive-only history.

---

## Folder Structure

```
Cold_Calling_Agent/
├── index.html · .nojekyll     # GitHub Pages case study
├── assets/                    # CSS/JS + 24 screenshots (1440×900 / 960×600)
├── web/                       # Next.js product (Vercel Root Directory = web)
│   ├── app/                   # pages + API routes
│   ├── components/            # TalkToAgent, OutboundDialer, CallHistory, CallDetail
│   ├── lib/                   # prompts, speech, archive, githubSync
│   └── public/call-archive/   # permanent recordings + index.json
├── scripts/                   # archive sync, seed, figures, Pages builder
├── prompts/ · docs/ · config/
├── .github/workflows/         # recording archive Action
├── RUN.cmd · package.json · LICENSE
└── .env.example               # placeholders only (never commit secrets)
```

---

## Environment Variables

Copy [`.env.example`](.env.example) → `.env` for local work, and add the same names in **Vercel → Project → Settings → Environment Variables** (Production, and Preview if you use it). Never commit real values — placeholders only below. After changing Vercel env vars, **Redeploy**.

### Required to sign in (without these, nobody can log in)

| Variable | Required | What to set | Where to get it |
|----------|----------|-------------|-----------------|
| `ADMIN_USERNAME` | Yes | The login username (3+ characters) | From the credentials file generated for this demo (not in the repo) |
| `ADMIN_PASSWORD_HASH` | Yes | scrypt hash in the form `scrypt$N$r$p$<salt>$<hash>` — **not** the password itself | Same credentials file. To rotate the password later, generate a new hash and update this var, then redeploy |
| `SESSION_SECRET` | Yes | 32+ random characters. Changing it signs everyone out | Same credentials file |

### VAPI (voice, history, archive)

| Variable | Required | What to set | Where to get it |
|----------|----------|-------------|-----------------|
| `VAPI_WEBHOOK_SECRET` | Yes, or every webhook is rejected (401) | A long random secret (24+ characters) | From the credentials file. Set the **same** value in VAPI → Assistant (and Phone Number, if it has a Server URL) → Server URL → Secret. VAPI sends it as the `X-Vapi-Secret` header |
| `VAPI_API_KEY` | Yes, for live history, outbound, recording fallback, and the archive Action | Your VAPI **private** API key | VAPI dashboard → Organization / API keys (never a public key) |
| `VAPI_PUBLIC_KEY` | Yes, for the in-browser Call Agent | Your VAPI **public** key | VAPI dashboard. Served to the browser only after login (`/api/vapi/config`) |
| `VAPI_ASSISTANT_ID` | Yes, for Call Agent and outbound | The assistant id | VAPI dashboard → Assistants |
| `VAPI_PHONE_NUMBER_ID` | Only if you use the outbound dialer | The VAPI phone number id | VAPI dashboard → Phone numbers |
| `NEXT_PUBLIC_VAPI_PUBLIC_KEY` | No (legacy fallback) | Same as `VAPI_PUBLIC_KEY` if you still set it | Prefer the server-only `VAPI_PUBLIC_KEY` — `NEXT_PUBLIC_*` is baked into client JS |
| `NEXT_PUBLIC_VAPI_ASSISTANT_ID` | No (legacy fallback) | Same as `VAPI_ASSISTANT_ID` if you still set it | Prefer `VAPI_ASSISTANT_ID` |

Also add `VAPI_API_KEY` as a **GitHub repo secret** (Settings → Secrets and variables → Actions) so the archive workflow can download recordings.

### GitHub (rename, delete, Pull, reading archive from Vercel)

| Variable | Required | What to set | Where to get it |
|----------|----------|-------------|-----------------|
| `GITHUB_TOKEN` | Yes, on Vercel, for Pull / rename / delete / the (A) check against GitHub | A personal access token with `contents:write` on this repo (classic `repo` scope, or fine-grained Contents: Read and write). `repository_dispatch` for the Pull button also needs Actions access (classic `repo` is enough) | GitHub → Settings → Developer settings → Personal access tokens. Store it only in Vercel env, never in the repo |
| `GITHUB_REPO` | Yes on Vercel if auto-detect is not enough | `owner/repo`, e.g. `your-user/Cold_Calling_Agent` | Your GitHub repository. On Vercel this is often filled in automatically as `VERCEL_GIT_REPO_OWNER` / `VERCEL_GIT_REPO_SLUG` |
| `ARCHIVE_GITHUB_TOKEN` | Optional | Same kind of token as `GITHUB_TOKEN`. Preferred in GitHub Actions so archive commits are authored as you | Optional repo secret; the workflow falls back to the built-in `GITHUB_TOKEN` |
| `GH_TOKEN` | Optional | Alias of `GITHUB_TOKEN` | Same as `GITHUB_TOKEN` |

`VERCEL`, `VERCEL_GIT_REPO_OWNER`, `VERCEL_GIT_REPO_SLUG`, and (in Actions) `GITHUB_REPOSITORY` are set automatically. Do not put them in `.env`.

### Optional app settings

| Variable | Required | What to set | Where to get it |
|----------|----------|-------------|-----------------|
| `HISTORY_INCLUDE_VAPI` | No (default `1`) | `1` = show live VAPI rows plus the archive (hybrid); `0` = archive-only | You choose |
| `OUTBOUND_MAX_PER_HOUR` | No (default `10`) | A positive integer — max outbound calls per hour, per server instance | You choose |
| `COOKIE_SECURE` | No | `1` to force the `Secure` flag on the session cookie even when `NODE_ENV` is not `production` | You choose. Production already sets Secure |
| `NODE_ENV` | Set by the host | `production` on Vercel / `next start`; `development` for `next dev` | Next.js / Vercel set this |
| `APP_URL` | No (not read by the app) | Your public site URL, e.g. `https://your-app.vercel.app` | Useful as a reminder of the webhook URL to paste into VAPI |
| `GROQ_API_KEY` | No, not used by the Next.js app at runtime | A Groq API key (`gsk_…`) | [console.groq.com/keys](https://console.groq.com/keys). Usually pasted into the **VAPI dashboard** (or `scripts/add-groq-credential.js`), not Vercel |

### Archive script / GitHub Action only

These are used by `scripts/archive-recordings.js` and the workflow. You do not need them on Vercel unless you override a default. Leave them unset to use the defaults.

| Variable | Default | What to set |
|----------|---------|-------------|
| `ARCHIVE_MAX_PAGES` | Scan back ~16 days, hard cap 50 | Integer 1–50 if you want a smaller/larger VAPI list |
| `ARCHIVE_RETENTION_DAYS` | `16` | How far back the script pages through VAPI |
| `ARCHIVE_FAIL_WINDOW_HOURS` | `48` | Failures on older calls are treated as “expired on VAPI”, not a workflow failure |
| `ARCHIVE_HTTP_TIMEOUT_MS` | `25000` | Per-download timeout |
| `ARCHIVE_FAST` | Action sets `1` on webhook/Pull, `0` on the daily cron | `1` skips metadata refresh for calls that already have verified audio |
| `ARCHIVE_RETRY_WAITS` | Action sets `8,12,20` on webhook/Pull | Comma-separated seconds to wait and retry if audio is still pending |
| `ARCHIVE_VERBOSE` | unset | `1` to log every failed download attempt |
| `ARCHIVE_STATUS_FILE` | a temp path | Where the script writes a JSON status summary (the Action sets this) |
| `ARCHIVE_SYNC_TIMEOUT_MS` | `120000` | Local (non-Vercel) Pull only — how long to wait for the script |
| `GITHUB_ARCHIVE_CACHE_MS` | `60000` | How long Vercel caches the GitHub archive tree when computing `(A)` |

`ARCHIVE_SYNC_SECRET` is no longer used (Pull requires a signed-in session). You can delete it from Vercel if it is still there.

Never commit real `.env` files.

---

## Login lock

This demo is locked: **every page** redirects to `/login`, and **every API** returns `401` without a valid signed session cookie (`HttpOnly`, `Secure` in production, `SameSite=Lax`, 12 hours). The only things reachable while signed out are `/login`, `POST /api/auth/login`, the static files the login page needs, and `POST /api/webhook` (protected by `VAPI_WEBHOOK_SECRET`, not the cookie).

There are **no default passwords**. Credentials live only with you and in Vercel env vars — never in the repo or git history. If `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, or `SESSION_SECRET` is missing or malformed, login returns `503` and stays locked until you set them and redeploy.

**Webhook setup:** in VAPI, set Server URL to `https://<your-vercel-domain>/api/webhook` and put the same value as `VAPI_WEBHOOK_SECRET` in the Secret field. Requests without that header (or with the wrong value) get `401`.

The `/login` page shows these rules in a visible note. A `429` response includes a countdown of the remaining wait.

---

## Lockout

These numbers match the login code (`web/lib/lockoutPolicy.ts` and `POST /api/auth/login`).

| Rule | What the code does |
|------|--------------------|
| Per IP | **5** failed sign-ins from one IP in **15 minutes** locks that IP for **15 minutes**. During the lock, even the **correct password is rejected** (`429`). The error (and the Sign in button) show the remaining wait, e.g. “Try again in 12 min 40 sec.” |
| Short rate limit | **10** login requests in **1 minute** from one IP (a burst, not necessarily 10 failures) get a short `429`. This is a 1-minute window, not the 15-minute lock. The message shows how many seconds are left in that window. |
| Global cap | **30** failed sign-ins across **all** IPs in **15 minutes** locks **everyone** for **5 minutes**. Safety net if a client forges IP headers. The message says sign-in is paused for everyone and shows the remaining wait. |
| Successful login | Clears **that IP’s** failure count only. Other IPs are not affected by a single-IP lock (unless the global cap was hit). The all-visitors cap is **not** cleared by one successful login — it expires with its 15-minute window, or on a redeploy. |
| Memory | Counts live **in memory, per server instance**. A redeploy, restart, or a new Vercel instance **resets** them immediately. Different instances do not share the counter. |

**How the owner gets back in**

1. **Wait** until the lock expires (up to 15 minutes for one IP, or 5 minutes if it was the global cap). The login page shows the remaining time. **Or redeploy / restart** the app to clear the in-memory counters immediately.
2. Sign in with the username and password from the credentials file.
3. If you **forgot the password**: generate a new scrypt hash, update `ADMIN_PASSWORD_HASH` in Vercel (and `ADMIN_USERNAME` if you change that too), redeploy, then sign in. The password itself is never stored on the server — only the hash. Changing `SESSION_SECRET` signs everyone out (old cookies stop working) but does not by itself clear a lock unless the process also restarts.

---

## Archive workflow

1. A call ends. VAPI POSTs `/api/webhook` with `X-Vapi-Secret`. The app checks the secret, skips a repeat of the same call for 10 minutes, and asks GitHub Actions to run (`repository_dispatch`).
2. You can also press **Pull latest recordings** (signed-in, 60-second cooldown) or wait for the **daily** cron (03:15 UTC / 08:15 Asia/Karachi).
3. The Action runs one job at a time. It downloads each recording to a temp file, checks size and audio magic bytes (≥1 KB of real audio), then moves it into place. A history row is written only after the file is good. Stub and partial files are deleted. Rows whose audio is missing are repaired if VAPI still has it.
4. It writes `manifest.json` (file, size, sha256), stages the **whole** `web/public/call-archive/` tree in one commit, checks every new audio blob is ≥1 KB, and pushes. If `main` moved, it retries up to 3 times. The job fails only when a *recent* recording (within `ARCHIVE_FAIL_WINDOW_HOURS`, default 48) could not be archived — older VAPI stubs are reported as expired, not as a red X every day.
5. The live site can flip a badge to `(A)` as soon as GitHub `main` has the row and the file (it reads the tree with `GITHUB_TOKEN`). A Vercel redeploy then also ships the files in the deployment.

---

## Setup

**Requirements:** Node 20+, Git, VAPI account, Groq (via VAPI). Optional GitHub PAT for archive rename/delete on Vercel.

```bash
git clone https://github.com/rohaan2802/Cold_Calling_Agent.git
cd Cold_Calling_Agent
copy .env.example .env
cd web
npm install
npm run dev
```

Windows one-click: double-click [`RUN.cmd`](RUN.cmd). For a local login, put the same `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, and `SESSION_SECRET` values in `web/.env.local` (gitignored).

**Deploy**

1. Import the repo on Vercel → set **Root Directory = `web`**
2. Add the env vars in the table above (at least the three login vars, `VAPI_WEBHOOK_SECRET`, the VAPI keys, and `GITHUB_TOKEN` / `GITHUB_REPO`). Values come from the credentials file and your VAPI / GitHub dashboards — never from the repo
3. In the VAPI dashboard, set Server URL to `https://<your-app>/api/webhook` and the Secret to the same value as `VAPI_WEBHOOK_SECRET`
4. Add `VAPI_API_KEY` as a GitHub Actions secret
5. Enable GitHub Pages from branch `main` / root for the case study site
6. After the first deploy, open the site — you should land on `/login`. Sign in with the credentials file, not anything from git

---

## Demo Walkthrough

1. Open [https://web-rouge-xi-23.vercel.app](https://web-rouge-xi-23.vercel.app) (or local `npm run dev`).
2. Choose **English** or **Urdu** → **Call Agent** → allow microphone → talk ~30–60s.
3. Sign in at `/login`, then start a call. End it → **Call History** → the new row shows `(V)` (or `(P)` once the row is listed but audio is still landing). The on-page legend explains each badge.
4. Optional: **Pull latest recordings** → wait ~1–3 minutes → **Refresh** → badge `(A)` once the row and audio are both on GitHub.
5. Open a call → play recording → rename (GitHub-backed on Vercel).
6. Optional: try **Outbound** with a US +1 number if credits/limits allow.

---

## Inputs, Methods, Outputs

| | Detail |
|--|--------|
| **Inputs** | Browser mic or E.164 US phone, language choice, VAPI + Groq credentials |
| **Methods** | VAPI orchestration · Deepgram Nova-3 · Groq GPT-OSS 120B · Elliot TTS V2 · Next.js 16 · GitHub Actions archive |
| **Saved outputs** | `web/public/call-archive/index.json` + audio · History rows · optional CSV |
| **Verification** | `npm run build` · live Call Agent · History refresh · archive Pull when tokens configured |

Saved archive fixtures are committed for demos; live checks depend on VAPI credits.

---

## Testing Checklist

| Step | Expected |
|------|----------|
| Open live demo | Home loads; Call Agent + Outbound visible |
| Call Agent English | Lock before call; natural replies; clean hangup |
| Call Agent Urdu | Roman Urdu only; mute recovery if TTS stalls |
| Call History | New row appears; Refresh updates badges |
| Pull + Refresh | `(A)` after archive Action completes |
| Detail page | Audio plays; rename persists on Vercel with tokens |
| `npm run build` | Next.js production build succeeds |
| Pages site | `index.html` gallery shows same 24 figures |

Outbound E2E may be blocked by free-number daily caps even when wallet credits remain.

---

## Results

| Check | Status |
|-------|--------|
| Live Vercel demo | Pass |
| EN Call Agent + prompts | Pass |
| UR Call Agent + mute recovery | Pass (retest after each deploy) |
| Outbound API | Pass (credits + free-number daily caps apply) |
| Archive webhook / Action | Pass |
| GitHub Pages files | Pass (`index.html` + `assets/`) |
| Figure set 24 × 1440×900 + 24 × 960×600 | Pass |

---

## Screenshots

Same 24 figures appear on the [GitHub Pages gallery](https://rohaan2802.github.io/Cold_Calling_Agent/#gallery). Click a preview for the full **1440 × 900** image. Previews are **960 × 600**, left-aligned.

### 1. Repository folder structure

<p align="left"><a href="assets/screenshots/01_repo_folder_structure.png"><img src="assets/thumbs/01_repo_folder_structure.png" alt="Repository folder structure" width="720"></a></p>

*Top-level map of web/, scripts/, docs/, prompts/, and CI.*

### 2. Voice pipeline architecture

<p align="left"><a href="assets/screenshots/02_voice_pipeline_architecture.png"><img src="assets/thumbs/02_voice_pipeline_architecture.png" alt="Voice pipeline architecture" width="720"></a></p>

*Browser/phone through VAPI, Deepgram, Groq, and Elliot TTS.*

### 3. Call Agent — English UI

<p align="left"><a href="assets/screenshots/03_call_agent_english_ui_mock.png"><img src="assets/thumbs/03_call_agent_english_ui_mock.png" alt="Call Agent — English UI" width="720"></a></p>

*Browser voice UI mock with language lock and notes from TalkToAgent.*

### 4. Call Agent — Urdu language lock

<p align="left"><a href="assets/screenshots/04_call_agent_urdu_language_lock.png"><img src="assets/thumbs/04_call_agent_urdu_language_lock.png" alt="Call Agent — Urdu language lock" width="720"></a></p>

*Roman Urdu rules and TTS constraints for Elliot.*

### 5. Outbound dialer flow

<p align="left"><a href="assets/screenshots/05_outbound_dialer_flow.png"><img src="assets/thumbs/05_outbound_dialer_flow.png" alt="Outbound dialer flow" width="720"></a></p>

*Steps from phone input through POST /api/outbound to VAPI call.*

### 6. Call History (A)/(V) badges

<p align="left"><a href="assets/screenshots/06_call_history_av_badges.png"><img src="assets/thumbs/06_call_history_av_badges.png" alt="Call History (A)/(V) badges" width="720"></a></p>

*Hybrid live VAPI vs permanent archive badge semantics.*

### 7. Permanent archive pipeline

<p align="left"><a href="assets/screenshots/07_permanent_archive_pipeline.png"><img src="assets/thumbs/07_permanent_archive_pipeline.png" alt="Permanent archive pipeline" width="720"></a></p>

*Webhook → GitHub Action → push → Vercel redeploy.*

### 8. Recording player & transcript

<p align="left"><a href="assets/screenshots/08_recording_player_transcript.png"><img src="assets/thumbs/08_recording_player_transcript.png" alt="Recording player & transcript" width="720"></a></p>

*Playback chrome with transcript excerpt from archive.*

### 9. englishSystemPrompt excerpt

<p align="left"><a href="assets/screenshots/09_english_system_prompt_excerpt.png"><img src="assets/thumbs/09_english_system_prompt_excerpt.png" alt="englishSystemPrompt excerpt" width="720"></a></p>

*First lines of English Alex system prompt from repo.*

### 10. urduSystemPrompt excerpt

<p align="left"><a href="assets/screenshots/10_urdu_system_prompt_excerpt.png"><img src="assets/thumbs/10_urdu_system_prompt_excerpt.png" alt="urduSystemPrompt excerpt" width="720"></a></p>

*Urdu prompt rules: Roman Urdu and never-silent.*

### 11. speechConfig turn-taking

<p align="left"><a href="assets/screenshots/11_speech_config_turn_taking.png"><img src="assets/thumbs/11_speech_config_turn_taking.png" alt="speechConfig turn-taking" width="720"></a></p>

*LiveKit endpointing (EN) vs Urdu transcription plan.*

### 12. TalkToAgent buildOverrides

<p align="left"><a href="assets/screenshots/12_talk_to_agent_build_overrides.png"><img src="assets/thumbs/12_talk_to_agent_build_overrides.png" alt="TalkToAgent buildOverrides" width="720"></a></p>

*Per-language Groq model and Elliot voice overrides.*

### 13. Outbound API route

<p align="left"><a href="assets/screenshots/13_outbound_api_route_snippet.png"><img src="assets/thumbs/13_outbound_api_route_snippet.png" alt="Outbound API route" width="720"></a></p>

*Server route that starts VAPI phone calls.*

### 14. Webhook end-of-call archive

<p align="left"><a href="assets/screenshots/14_webhook_end_of_call_archive.png"><img src="assets/thumbs/14_webhook_end_of_call_archive.png" alt="Webhook end-of-call archive" width="720"></a></p>

*end-of-call-report handler and GitHub dispatch.*

### 15. githubSync on read-only Vercel

<p align="left"><a href="assets/screenshots/15_github_sync_rename_delete_vercel.png"><img src="assets/thumbs/15_github_sync_rename_delete_vercel.png" alt="githubSync on read-only Vercel" width="720"></a></p>

*Rename/delete via GitHub when Vercel FS cannot write.*

### 16. Next.js App Router map

<p align="left"><a href="assets/screenshots/16_nextjs_app_router_map.png"><img src="assets/thumbs/16_nextjs_app_router_map.png" alt="Next.js App Router map" width="720"></a></p>

*app/, components/, and lib/ responsibilities.*

### 17. Environment variables

<p align="left"><a href="assets/screenshots/17_env_vars_public_vs_secret.png"><img src="assets/thumbs/17_env_vars_public_vs_secret.png" alt="Environment variables" width="720"></a></p>

*Public NEXT_PUBLIC_* vs server secrets (.env.example).*

### 18. Demo archive seed overview

<p align="left"><a href="assets/screenshots/18_demo_call_archive_seed_overview.png"><img src="assets/thumbs/18_demo_call_archive_seed_overview.png" alt="Demo archive seed overview" width="720"></a></p>

*call-archive index and demo-wav seed files.*

### 19. Mobile Call History badges

<p align="left"><a href="assets/screenshots/19_mobile_call_history_badges_row.png"><img src="assets/thumbs/19_mobile_call_history_badges_row.png" alt="Mobile Call History badges" width="720"></a></p>

*Responsive badge row and source styling.*

### 20. Hard refresh (no blink)

<p align="left"><a href="assets/screenshots/20_refresh_hard_fetch_no_blink.png"><img src="assets/thumbs/20_refresh_hard_fetch_no_blink.png" alt="Hard refresh (no blink)" width="720"></a></p>

*CallHistory hard fetch without blanking the list.*

### 21. Local setup & Vercel

<p align="left"><a href="assets/screenshots/21_setup_npm_run_vercel.png"><img src="assets/thumbs/21_setup_npm_run_vercel.png" alt="Local setup & Vercel" width="720"></a></p>

*npm install, RUN.cmd, and deployment steps.*

### 22. Testing checklist

<p align="left"><a href="assets/screenshots/22_testing_checklist_en_ur_outbound.png"><img src="assets/thumbs/22_testing_checklist_en_ur_outbound.png" alt="Testing checklist" width="720"></a></p>

*EN/UR verified items and outbound limit note.*

### 23. Known limitations

<p align="left"><a href="assets/screenshots/23_limitations_credits_elliot_urdu.png"><img src="assets/thumbs/23_limitations_credits_elliot_urdu.png" alt="Known limitations" width="720"></a></p>

*Credits, outbound caps, and Elliot Urdu TTS.*

### 24. Results summary

<p align="left"><a href="assets/screenshots/24_results_summary_recruiter.png"><img src="assets/thumbs/24_results_summary_recruiter.png" alt="Results summary" width="720"></a></p>

*Shipped features and live links for recruiters.*


---

## Limitations

- VAPI wallet credits are not daily-renewing; free US numbers also cap outbound attempts/day.
- Elliot TTS is English-first; Urdu is spoken as **Roman Urdu** (Latin script).
- Vercel FS is read-only — rename/delete need `GITHUB_TOKEN` + `GITHUB_REPO`.
- GitHub Pages is the portfolio site; the interactive product runs on Vercel.
- International dialing is out of scope for the free US number path.

---

## Troubleshooting

| Symptom | Likely fix |
|---------|------------|
| Call Agent won’t start | Sign in, then check `VAPI_PUBLIC_KEY` / `VAPI_ASSISTANT_ID` (or the legacy `NEXT_PUBLIC_VAPI_*` fallbacks) and browser mic permission |
| No history rows | Confirm `HISTORY_INCLUDE_VAPI` and VAPI key; try Refresh |
| Stuck on `(V)` or `(P)` | Pull recordings, or wait for the webhook / daily Action; confirm `VAPI_API_KEY` in Actions secrets and `VAPI_WEBHOOK_SECRET` in VAPI + Vercel |
| Rename fails on Vercel | Set `GITHUB_TOKEN` + `GITHUB_REPO` |
| Urdu sounds broken / silent | Keep replies Roman Urdu only (no Arabic script) |
| Outbound rejected | Free-number daily limit or missing `VAPI_PHONE_NUMBER_ID` |
| Sent to `/login` and cannot sign in | Confirm the three login env vars are set in Vercel and you redeployed. If you just failed 5 times, wait up to 15 minutes for that connection (the page shows the remaining time). After 30 failed tries across all visitors in 15 minutes, wait up to 5 minutes for the everyone-pause. Or redeploy to clear the in-memory lock. Forgotten password: update `ADMIN_PASSWORD_HASH` and redeploy |
| Webhook / new calls never archive | Set the same `VAPI_WEBHOOK_SECRET` in Vercel and in VAPI Server URL Secret; confirm `GITHUB_TOKEN` can dispatch the workflow |

---

## License

MIT — see [`LICENSE`](LICENSE).

---

## About the Author

**Mohammad Rohaan** · BS Computer Science

- GitHub: [@rohaan2802](https://github.com/rohaan2802)
- Email: [m.rohaanarshad@gmail.com](mailto:m.rohaanarshad@gmail.com)

If this portfolio piece helped, a ⭐ on the repo is appreciated.
