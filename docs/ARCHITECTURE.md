# Architecture — Cold_Calling_Agent (Vantora · Alex)

Recruiter-facing map of how the product is structured. Product source of truth: `web/`. Case study: root `index.html` + `assets/`.

## Surfaces

| Surface | Entry | Role |
|---------|-------|------|
| Home | `web/app/page.tsx` | Call Agent + Outbound dialer shell |
| Call Agent | `web/components/TalkToAgent.tsx` | Browser mic sessions with EN/UR language lock |
| Outbound dialer | `web/components/OutboundDialer.tsx` + `web/app/api/outbound/route.ts` | Server-side VAPI phone call start (US +1) |
| Call History | `web/app/calls/page.tsx` + `CallHistory.tsx` | Hybrid list: `(A)` archived, `(P)` archiving, `(V)` live VAPI, with an on-page legend |
| Call detail | `web/app/calls/[id]/page.tsx` + `CallDetail.tsx` | Recording player, transcript, rename/delete |
| Portfolio site | `index.html` + `assets/` | GitHub Pages case study |

## Voice stack (runtime)

```
Browser mic / PSTN phone
        │
        ▼
      VAPI  ──► Deepgram Nova-3 (STT)
        │
        ├──► Groq GPT-OSS 120B (LLM, per-language overrides)
        │
        └──► Elliot TTS V2 (EN native; UR = Roman Urdu Latin)
```

Config highlights:

- `speechConfig.ts` — endpointing, keywords, idle timing, voice speed `0.9`
- `englishSystemPrompt.ts` / `urduSystemPrompt.ts` — Alex sales + never-silent rules
- `languageLock.ts` — lock phrases injected once per call
- `TalkToAgent.tsx` — `buildOverrides(lang)` for model/voice/transcriber

## API map

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/calls` | Hybrid history list (`hard=1` for no-cache refresh) |
| `GET` | `/api/calls/[id]` | Call metadata + transcript fields |
| `PATCH` / `DELETE` | `/api/calls/[id]` | Rename / delete (GitHub-backed on Vercel) |
| `GET` | `/api/calls/[id]/recording` | Audio stream / redirect |
| `POST` | `/api/outbound` | Start outbound US call |
| `POST` | `/api/webhook` | VAPI end-of-call → archive dispatch (requires `X-Vapi-Secret`) |
| `POST` | `/api/auth/login` · `/api/auth/logout` | Sign in / sign out |
| `POST` / `GET` | `/api/archive/sync` | Manual Pull / status (signed-in session) |

## Permanent archive pipeline

```
end-of-call webhook  →  GitHub Action  →  verified push (audio + index + manifest)  →  Vercel redeploy
         ↑                    ↑
   /api/webhook         daily cron + UI Pull button
   (X-Vapi-Secret)
```

- Storage: `web/public/call-archive/index.json` + `audio/`
- Tombstones: `deleted.json`
- Vercel FS is read-only → `githubSync.ts` uses the GitHub Data API (one atomic commit) for rename/delete

## History semantics

| Badge | Meaning |
|-------|---------|
| `(A)` | Archived: index row **and** a verified (≥1 KB) audio file are both on GitHub main |
| `(P)` | Archiving: the row exists but the audio file is not on GitHub yet (playback still from VAPI) |
| `(V)` | Live VAPI only — not archived yet (audio may expire after ~14 days) |

`HISTORY_INCLUDE_VAPI=1` (default) merges live + archive; set `0` for archive-only.

## Login lock

`proxy.ts` plus `requireSession` on every API: signed-out visitors only reach `/login`, the login API, static login assets, and `/api/webhook` (shared secret). Session cookie is HttpOnly, Secure in production, SameSite=Lax, 12 hours. Failed logins lock that IP after 5 tries in 15 minutes (15-minute lock, even with the correct password); 10 requests per minute per IP is a short rate limit; 30 failures across all IPs in 15 minutes locks everyone for 5 minutes. A successful login resets that IP’s count only. Counters are in-memory per instance (a redeploy resets them). The login page and `429` responses show the remaining wait.

## Deploy topology

| Piece | Where |
|-------|--------|
| Product UI + APIs | Vercel project, Root Directory = `web` |
| Portfolio site | GitHub Pages from repo root (`index.html`) |
| Archive commits | GitHub Actions on this repository |

## Verify locally

```bash
cd web
npm install
npm run build
npm run dev
```

Then: Call Agent → end call → Call History → optional Pull → Refresh.
