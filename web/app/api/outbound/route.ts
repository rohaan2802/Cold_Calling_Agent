import { NextResponse } from "next/server";
import {
  extractRawError,
  friendlyUserError,
  userMsg,
  validateOutboundPhone,
} from "@/lib/callErrors";
import { speechCaptureOverrides, VOICE_SPEED, VOICE_VERSION } from "@/lib/speechConfig";
import {
  ENGLISH_END_MESSAGE,
  ENGLISH_FIRST_MESSAGE,
  ENGLISH_SYSTEM_PROMPT,
} from "@/lib/englishSystemPrompt";
import { vapiFetch } from "@/lib/vapi";
import { jsonError, requireSession, sameOrigin } from "@/lib/apiGuard";
import { rateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

/** Real phone calls cost money: signed-in owner only, same-origin, and throttled. */
const PER_MINUTE = 2;
const PER_HOUR = Number(process.env.OUTBOUND_MAX_PER_HOUR || 10);

export async function POST(req: Request) {
  const denied = await requireSession(req);
  if (denied) return denied;
  if (!sameOrigin(req)) return jsonError("Request blocked.", 403);
  if (!rateLimit("outbound:min", PER_MINUTE, 60_000) || !rateLimit("outbound:hour", PER_HOUR, 3_600_000)) {
    return jsonError("Too many outbound calls. Please wait before dialing again.", 429);
  }
  try {
    let body: { number?: string };
    if (Number(req.headers.get("content-length") || 0) > 1024) {
      return NextResponse.json({ error: userMsg("phoneInvalid") }, { status: 400 });
    }
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: userMsg("phoneInvalid") }, { status: 400 });
    }

    const validated = validateOutboundPhone(String(body.number || ""));
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const assistantId = process.env.VAPI_ASSISTANT_ID || process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID;
    const phoneNumberId = process.env.VAPI_PHONE_NUMBER_ID;

    if (!assistantId || !phoneNumberId || phoneNumberId.includes("your_phone")) {
      return NextResponse.json({ error: userMsg("configMissing") }, { status: 500 });
    }

    // Longer idle timeouts; still no silence hangup from short pauses
    const speech = speechCaptureOverrides("en", { endOnSilence: false });

    const res = await vapiFetch("/call", {
      method: "POST",
      body: JSON.stringify({
        assistantId,
        phoneNumberId,
        customer: { number: validated.e164 },
        assistantOverrides: {
          firstMessage: ENGLISH_FIRST_MESSAGE,
          endCallMessage: ENGLISH_END_MESSAGE,
          variableValues: { preferredLanguage: "English" },
          model: {
            provider: "groq",
            model: "llama-3.3-70b-versatile",
          temperature: 0.65,
          maxTokens: 160,
          messages: [{ role: "system", content: ENGLISH_SYSTEM_PROMPT }],
          },
          voice: {
            provider: "vapi",
            voiceId: "Elliot",
            version: VOICE_VERSION,
            language: "en",
            speed: VOICE_SPEED,
          },
          ...speech,
        },
      }),
    });

    let data: Record<string, unknown> = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }

    if (!res.ok) {
      const raw = extractRawError(data?.message ?? data?.error ?? data);
      return NextResponse.json(
        { error: friendlyUserError(raw || userMsg("genericStart"), "start") },
        { status: res.status === 401 || res.status === 403 ? 502 : res.status >= 400 && res.status < 600 ? res.status : 400 }
      );
    }

    const reason = String(data?.endedReason || "");
    if (/insufficient-credits|daily-limit|error/i.test(reason)) {
      return NextResponse.json(
        { error: friendlyUserError(reason, "start") },
        { status: 402 }
      );
    }

    return NextResponse.json({ ok: true, id: data?.id, status: data?.status });
  } catch (err) {
    return NextResponse.json(
      { error: friendlyUserError(err, "start") },
      { status: 500 }
    );
  }
}
