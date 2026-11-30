"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { isSessionNotFresh } from "@/lib/sessions";

export type SessionActionState = { error: string | null; done: boolean };

const FAILED = "Your sessions could not be changed. Please try again.";
const NOT_FRESH = "For your security, sign in again before ending a single session.";
const SIGNED_OUT = "Your session has ended. Sign in again to manage your sessions.";

/** Maps a Better Auth refusal to a message without logging tokens or the session list. */
function failure(error: unknown, action: string): SessionActionState {
  if (isSessionNotFresh(error)) return { error: NOT_FRESH, done: false };
  const status = typeof error === "object" && error !== null && "statusCode" in error ? (error as { statusCode: unknown }).statusCode : null;
  if (status === 401) return { error: SIGNED_OUT, done: false };
  console.error(`${action} failed`, typeof status === "number" ? `(status ${status})` : "(no status)");
  return { error: FAILED, done: false };
}

/**
 * Signs out one of the caller's other sessions, named by its session ID. The token is found
 * on the server from the caller's own session list, so the browser never holds one, and an ID
 * that is not the caller's, or is this device's own session, is refused.
 */
export async function signOutSession(sessionId: string): Promise<SessionActionState> {
  if (typeof sessionId !== "string" || sessionId.length === 0 || sessionId.length > 255) {
    return { error: "That session could not be found. Refresh the page and try again.", done: false };
  }
  const requestHeaders = await headers();
  try {
    const current = await auth.api.getSession({ headers: requestHeaders });
    if (!current) return { error: SIGNED_OUT, done: false };
    const sessions = await auth.api.listSessions({ headers: requestHeaders });
    const target = sessions.find(session => session.id === sessionId);
    if (!target) {
      revalidatePath("/settings/sessions");
      return { error: "That session has already ended.", done: false };
    }
    if (target.token === current.session.token) {
      return { error: "Use Log out to end the session on this device.", done: false };
    }
    await auth.api.revokeSession({ headers: requestHeaders, body: { token: target.token } });
  } catch (error) {
    return failure(error, "Sign out session");
  }
  revalidatePath("/settings/sessions");
  return { error: null, done: true };
}

/** Signs out every session of the caller except this device's. */
export async function signOutOtherSessions(): Promise<SessionActionState> {
  try {
    await auth.api.revokeOtherSessions({ headers: await headers() });
  } catch (error) {
    return failure(error, "Sign out other sessions");
  }
  revalidatePath("/settings/sessions");
  return { error: null, done: true };
}
