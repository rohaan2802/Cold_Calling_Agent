/**
 * Login lockout numbers — used by the login API and the on-page note
 * so the documented rules cannot drift from the code.
 *
 * Counters are in-memory, per server instance. A redeploy / restart clears them.
 * A successful login clears that IP’s failure count only (not the global cap).
 */
export const LOCKOUT = {
  /** Failed sign-ins from one IP within ipWindowMin → lock that IP for ipLockMin. */
  ipFailures: 5,
  ipWindowMin: 15,
  ipLockMin: 15,
  /** Login POSTs from one IP within this many milliseconds. */
  ratePerMinute: 10,
  rateWindowMs: 60_000,
  /** Failed sign-ins across all IPs within globalWindowMin → lock everyone for globalLockMin. */
  globalFailures: 30,
  globalWindowMin: 15,
  globalLockMin: 5,
} as const;

export const LOCKOUT_SCOPE_IP = "ip" as const;
export const LOCKOUT_SCOPE_GLOBAL = "global" as const;
export const LOCKOUT_SCOPE_RATE = "rate" as const;
export type LockoutScope = typeof LOCKOUT_SCOPE_IP | typeof LOCKOUT_SCOPE_GLOBAL | typeof LOCKOUT_SCOPE_RATE;

/** Human wait text, e.g. "23 seconds", "1 min 5 sec", "12 minutes". */
export function formatWait(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  if (s < 60) return `${s} second${s === 1 ? "" : "s"}`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (r === 0) return `${m} minute${m === 1 ? "" : "s"}`;
  return `${m} min ${r} sec`;
}

export function lockoutMessage(scope: LockoutScope, retryAfterSec: number): string {
  const wait = formatWait(retryAfterSec);
  if (scope === LOCKOUT_SCOPE_GLOBAL) {
    return (
      `Sign-in is paused for everyone after ${LOCKOUT.globalFailures} failed attempts ` +
      `across all visitors in ${LOCKOUT.globalWindowMin} minutes. Try again in ${wait}.`
    );
  }
  if (scope === LOCKOUT_SCOPE_RATE) {
    return (
      `Too many sign-in requests from this connection (limit ${LOCKOUT.ratePerMinute} per minute). ` +
      `Try again in ${wait}.`
    );
  }
  return (
    `This connection is locked after ${LOCKOUT.ipFailures} failed sign-ins in ${LOCKOUT.ipWindowMin} minutes. ` +
    `The correct password is also rejected until the lock ends. Try again in ${wait}.`
  );
}
