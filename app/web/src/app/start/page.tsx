import { redirect } from "next/navigation";
import { displayPreferences } from "@/lib/preference-data";
import { startPath } from "@/lib/preferences";

/**
 * Opens the user's chosen start page (US-37, ADR-075): Dashboard, Projects, or one of their teams'
 * projects. Signing in and "Back to app" come here. A team they have left, or preferences that
 * can't be read, open the dashboard.
 */
export default async function StartPage() {
  redirect(startPath(await displayPreferences()));
}
