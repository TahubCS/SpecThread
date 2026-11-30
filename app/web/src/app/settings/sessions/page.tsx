import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SessionsPanel } from "@/components/sessions-panel";
import { TimeZoneProvider } from "@/components/time-zone";
import { getTimeZone } from "@/lib/preference-data";
import { auth } from "@/lib/auth";
import { isSessionNotFresh, toSessionRows, type SessionRow } from "@/lib/sessions";

export const metadata: Metadata = { title: "Sessions", robots: { index: false, follow: false } };

/**
 * Lists the caller's active sessions (US-41, ADR-072). Better Auth lists them only to a session
 * signed in within its fresh age (a day); an older one is asked to sign in again. Tokens are
 * read here and never sent to the browser.
 */
export default async function SessionsPage() {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) redirect("/login?next=%2Fsettings%2Fsessions");
  let rows: SessionRow[] | null;
  try {
    rows = toSessionRows(await auth.api.listSessions({ headers: requestHeaders }), session.session.token);
  } catch (error) {
    if (!isSessionNotFresh(error)) throw error;
    rows = null;
  }
  return <TimeZoneProvider timeZone={await getTimeZone()}><SessionsPanel rows={rows} /></TimeZoneProvider>;
}
