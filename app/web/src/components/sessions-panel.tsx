"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { formatDate, formatDateTime } from "@/lib/projects";
import { useTimeZone } from "@/components/time-zone";
import { SIGN_IN_AGAIN_PATH, type SessionRow } from "@/lib/sessions";
import { signOutOtherSessions, signOutSession, type SessionActionState } from "@/app/settings/session-actions";

const initial: SessionActionState = { error: null, done: false };

/** One other session with its own confirmation, so ending it takes two deliberate clicks. */
function OtherSession({ row }: { row: SessionRow }) {
  const timeZone = useTimeZone();
  const [state, action, pending] = useActionState(signOutSession.bind(null, row.id), initial);
  const [confirming, setConfirming] = useState(false);
  return (
    <li>
      <span className="session-row">
        <strong>{row.device}</strong>
        <span className="muted">Signed in {formatDateTime(row.signedInAt, timeZone)} · Last active {formatDate(row.lastActiveAt, timeZone)}</span>
        {state.error && <span role="alert" className="notice notice-error">{state.error}</span>}
      </span>
      {confirming ? (
        <form className="form-actions" action={action} aria-label={`Confirm signing out ${row.device}`}>
          <button className="button danger" type="submit" disabled={pending}>{pending ? "Signing out..." : "Yes, sign it out"}</button>
          <button className="button secondary" type="button" disabled={pending} onClick={() => setConfirming(false)}>Cancel</button>
        </form>
      ) : (
        <button className="button secondary" type="button" onClick={() => setConfirming(true)}
          aria-label={`Sign out ${row.device}, signed in ${formatDateTime(row.signedInAt, timeZone)}`}>
          Sign out
        </button>
      )}
    </li>
  );
}

/** Ends every session except this one, after confirmation. Works even when the list can't be shown. */
function SignOutOthers() {
  const [state, action, pending] = useActionState(signOutOtherSessions, initial);
  const [confirming, setConfirming] = useState(false);
  return (
    <section className="panel stack" aria-labelledby="others-heading">
      <h2 id="others-heading">Other devices</h2>
      <p className="muted">Sign out everywhere except this device, for example after using a shared computer.</p>
      {state.error && !pending && <p role="alert" className="notice notice-error">{state.error}</p>}
      {pending && <p role="status" className="muted">Signing out other sessions...</p>}
      {state.done && !pending && <p role="status" className="muted">Every other session was signed out.</p>}
      {confirming ? (
        <form className="form-actions" action={() => { setConfirming(false); action(); }}
          aria-label="Confirm signing out all other sessions">
          <button className="button danger" type="submit" disabled={pending}>{pending ? "Signing out..." : "Yes, sign out all other sessions"}</button>
          <button className="button secondary" type="button" disabled={pending} onClick={() => setConfirming(false)}>Cancel</button>
        </form>
      ) : (
        <div className="form-actions">
          <button className="button secondary" type="button" disabled={pending} onClick={() => setConfirming(true)}>Sign out all other sessions</button>
        </div>
      )}
    </section>
  );
}

/** Signs this device out, then opens sign-in, which returns to Sessions. */
function SignInAgain() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function signInAgain() {
    setBusy(true);
    setError(null);
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error("sign out refused");
      router.push(SIGN_IN_AGAIN_PATH);
      router.refresh();
    } catch {
      setError("Unable to sign out. Please try again.");
      setBusy(false);
    }
  }
  return (
    <>
      {error && <p role="alert" className="notice notice-error">{error}</p>}
      <button className="button" type="button" disabled={busy} onClick={signInAgain}>{busy ? "Signing out..." : "Sign in again"}</button>
    </>
  );
}

/**
 * The Sessions page (US-41). With `rows`, lists this device first and the others with a sign-out
 * each. Without them (Better Auth lists sessions only to a recent sign-in), explains why and
 * offers to sign in again; signing out every other session still works.
 */
export function SessionsPanel({ rows }: { rows: SessionRow[] | null }) {
  const timeZone = useTimeZone();
  const current = rows?.find(row => row.current);
  const others = rows?.filter(row => !row.current) ?? [];
  return (
    <div className="scaffold-page account-page">
      <header className="scaffold-heading">
        <h1>Sessions</h1>
        <p>See where you are signed in and sign out devices you no longer use.</p>
      </header>
      {rows === null ? (
        <section className="panel stack" aria-labelledby="fresh-heading">
          <h2 id="fresh-heading">Sign in again to see your sessions</h2>
          <p className="muted">For your security, the list of your sessions is shown only within a day of signing in.</p>
          <SignInAgain />
        </section>
      ) : (
        <section className="panel stack" aria-labelledby="list-heading">
          <h2 id="list-heading">Signed in</h2>
          <ul className="method-list" aria-label="Your sessions">
            {current && (
              <li>
                <span className="session-row">
                  <strong>{current.device} <span className="muted">(this device)</span></strong>
                  <span className="muted">Signed in {formatDateTime(current.signedInAt, timeZone)} · Last active {formatDate(current.lastActiveAt, timeZone)}</span>
                </span>
                <span className="muted">Use Log out to end it</span>
              </li>
            )}
            {others.map(row => <OtherSession key={row.id} row={row} />)}
          </ul>
          {others.length === 0 && <p className="muted">You are not signed in anywhere else.</p>}
        </section>
      )}
      <SignOutOthers />
    </div>
  );
}
