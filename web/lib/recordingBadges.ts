import type { RecordingSource } from "@/lib/vapi";

export type BadgeCopy = {
  letter: RecordingSource;
  short: string;
  /** Tooltip / title attribute — one sentence. */
  title: string;
  /** What the badge shows on this call. */
  shows: string;
  /** Why this state exists. */
  why: string;
};

/**
 * Shared A / P / V copy for the history legend, detail page, and tooltips.
 * A is only shown when the server has confirmed the row AND a real (≥1 KB) audio file.
 */
export const RECORDING_BADGES: Record<RecordingSource, BadgeCopy> = {
  A: {
    letter: "A",
    short: "Archive",
    title: "Archived: the call record and a complete audio file are both saved on GitHub",
    shows: "This recording is saved permanently. Both the history row and a real audio file (at least 1 KB) are on GitHub.",
    why: "So the recording still plays after VAPI’s ~14-day retention ends.",
  },
  P: {
    letter: "P",
    short: "Archiving",
    title: "Archiving: the call is listed, but the audio file is not on GitHub yet",
    shows: "The call is already in the archive list, but the audio file has not arrived on GitHub yet (still uploading, or only a tiny stub was saved).",
    why: "Playback still comes from VAPI for now. After Pull or the daily job finishes (~1–3 min), this should become (A).",
  },
  V: {
    letter: "V",
    short: "Live VAPI",
    title: "Live from VAPI: not archived yet — press Pull recordings, or wait for the automatic job",
    shows: "This call exists only on VAPI so far. It has not been copied into the permanent archive.",
    why: "VAPI may delete the audio after about 14 days. Press “Pull latest recordings”, or wait for the end-of-call webhook or the daily archive job.",
  },
};

export const BADGE_LEGEND_INTRO =
  "These badges show where a recording is stored, and why that matters: VAPI only keeps audio for about 14 days, so this app copies finished calls into a permanent GitHub archive.";

export function badgeTooltip(src: RecordingSource): string {
  const b = RECORDING_BADGES[src];
  return `(${b.letter}) ${b.short} — ${b.title}`;
}
