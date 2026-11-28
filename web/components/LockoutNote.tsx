import { LOCKOUT } from "@/lib/lockoutPolicy";

/** Visible lockout rules — numbers come from LOCKOUT so they always match the API. */
export default function LockoutNote({ compact = false }: { compact?: boolean }) {
  const L = LOCKOUT;
  return (
    <aside className={`lockout-note${compact ? " is-compact" : ""}`} aria-labelledby="lockout-note-title">
      <h2 id="lockout-note-title">{compact ? "Sign-in lockout" : "If sign-in is locked"}</h2>
      <ul>
        <li>
          <strong>{L.ipFailures} failed tries</strong> from one connection in{" "}
          <strong>{L.ipWindowMin} minutes</strong> locks that connection for{" "}
          <strong>{L.ipLockMin} minutes</strong>, even with the correct password.
        </li>
        <li>
          <strong>{L.ratePerMinute} sign-in requests</strong> in one minute from one connection hit a
          short rate limit. Wait for the time shown in the error, then try again.
        </li>
        <li>
          <strong>{L.globalFailures} failed tries</strong> across all visitors in{" "}
          <strong>{L.globalWindowMin} minutes</strong> pauses sign-in for everyone for{" "}
          <strong>{L.globalLockMin} minutes</strong>.
        </li>
        <li>
          A successful sign-in resets that connection’s failure count. The all-visitors cap is not
          cleared by one success — it expires with its {L.globalWindowMin}-minute window, or on a
          redeploy.
        </li>
        <li>
          These counters live in server memory, separately on each instance. A{" "}
          <strong>redeploy or restart</strong> clears them immediately.
        </li>
      </ul>
      <p>
        The owner gets back in by waiting for the countdown in the error message, or by redeploying
        the app, then signing in with the saved credentials. If the password was forgotten, generate
        a new scrypt hash, set <code>ADMIN_PASSWORD_HASH</code> in Vercel (and{" "}
        <code>ADMIN_USERNAME</code> if that changed too), and redeploy. The password itself is never
        stored on the server. Changing <code>SESSION_SECRET</code> signs everyone out but does not
        clear a lock unless the process also restarts.
      </p>
    </aside>
  );
}
