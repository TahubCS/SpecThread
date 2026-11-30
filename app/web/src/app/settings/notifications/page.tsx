import type { Metadata } from "next";
import { NotificationSettingsForm } from "@/components/notification-settings-form";
import { TimeZoneProvider } from "@/components/time-zone";
import { apiFetch } from "@/lib/api";
import { parseNotificationSettings } from "@/lib/notification-settings";
import { getTimeZone } from "@/lib/preference-data";

export const metadata: Metadata = { title: "Notification settings", robots: { index: false, follow: false } };

/**
 * Whether the user gets comment emails (US-39, ADR-080). Like Preferences, a failed read shows the
 * error page, so nobody saves over a setting they couldn't see.
 */
export default async function NotificationSettingsPage() {
  const response = await apiFetch("/me/notification-settings");
  if (!response.ok) throw new Error(`GET /me/notification-settings returned ${response.status}.`);
  const settings = parseNotificationSettings(await response.json());
  return (
    <div className="scaffold-page account-page">
      <header className="scaffold-heading">
        <h1>Notification settings</h1>
        <p>Choose which emails SpecThread sends you. They apply to every team and project you&apos;re in.</p>
      </header>
      <TimeZoneProvider timeZone={await getTimeZone()}>
        <NotificationSettingsForm initial={{ ...settings, error: null, saved: false, attempt: 0 }} />
      </TimeZoneProvider>
    </div>
  );
}
