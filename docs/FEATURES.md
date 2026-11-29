# Features — Cold_Calling_Agent (Vantora · Alex)

## Call Agent (browser)

- Start a live voice session in the browser (microphone) without placing a phone call.
- Choose **English** or **Urdu** before the call; language stays locked for the whole session.
- Groq GPT-OSS 120B + Deepgram Nova-3 + Elliot TTS V2 via VAPI (`TalkToAgent.tsx` + `speechConfig.ts`).
- Natural turn-taking (LiveKit-style endpointing on EN; softer plan on UR).
- Urdu mute recovery: if Elliot stalls, a soft `say` rescue keeps the agent from freezing.

## Outbound dialer

- Enter a US (+1) E.164 number in the UI (`OutboundDialer.tsx`).
- Server route `POST /api/outbound` starts the VAPI phone call with the configured phone number id.
- Free VAPI numbers have daily attempt caps; wallet credits are separate.

## Call History

- Newest-first hybrid list with a visible **(A) / (P) / (V)** legend and hover tooltips on every row.
  - **`(A)` Archive** — the history row and a verified audio file (≥1 KB of real audio) are both on GitHub. Playback is permanent, so it still works after VAPI’s ~14-day retention.
  - **`(P)` Archiving** — the call is listed in the archive, but the audio file is not on GitHub yet. Playback still comes from VAPI; this should become `(A)` in about 1–3 minutes.
  - **`(V)` Live VAPI** — the call exists only on VAPI so far. Press **Pull latest recordings**, or wait for the webhook / daily job, or the audio can expire after ~14 days.
- Filters, search, CSV export (formula-safe).
- **Refresh** performs a hard fetch (`/api/calls?hard=1`) without blanking the list (no page blink).
- **Pull latest recordings** triggers the archive workflow (signed-in; 60-second cooldown on Vercel).

## Call detail

- Play archived or live recordings (`AmplifiedPlayer` / native audio). The same **(A) / (P) / (V)** legend and tooltips appear here.
- Download the original file, or optionally a boosted WAV made in the browser.
- View transcript excerpts when available.
- Rename / delete — on Vercel these write through `githubSync.ts` (GitHub Data API, one atomic commit) because the serverless FS is read-only.

## Permanent archive

- End-of-call webhook (shared secret `X-Vapi-Secret`) → GitHub `repository_dispatch` → archive Action → verified commit under `web/public/call-archive/` (audio + `index.json` + `manifest.json`) → Vercel redeploy.
- Daily cron (03:15 UTC) as a safety net; manual Pull for immediate sync. One run at a time; downloads are verified (≥1 KB, real audio) before a row is written.
- A badge becomes `(A)` only when the row **and** the audio file are on GitHub `main`.
- Demo WAV seeds keep the history useful even without live credits.

## Login lock

- Every page redirects to `/login`; every API returns 401 without a signed session cookie. Credentials live only in env vars (scrypt password hash + session secret) — never in the repo.
- The login page shows a visible lockout note. Failed logins: 5 tries per IP in 15 minutes locks that IP for 15 minutes (even with the correct password); 10 requests per minute per IP is a short rate limit; 30 failures across all IPs in 15 minutes locks everyone for 5 minutes. A successful login resets that IP’s count. The all-visitors cap is not cleared by one success — it expires with its 15-minute window, or on a redeploy. Counters are per instance and reset on a redeploy. A `429` shows the remaining wait.

## Portfolio presentation

- Root `README.md` + GitHub Pages `index.html` with the same 24 figures (1440×900 / 960×600).
- Light/dark themes, gallery search/filters, lightbox with keyboard and swipe.
