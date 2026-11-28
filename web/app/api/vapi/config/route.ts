import { NextResponse } from "next/server";
import { requireSession } from "@/lib/apiGuard";

export const dynamic = "force-dynamic";

/** Web SDK config — only for signed-in users (never baked into public JS). */
export async function GET(req: Request) {
  const denied = await requireSession(req);
  if (denied) return denied;
  const publicKey = process.env.VAPI_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPI_PUBLIC_KEY || "";
  const assistantId = process.env.VAPI_ASSISTANT_ID || process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID || "";
  return NextResponse.json(
    { publicKey, assistantId },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}
