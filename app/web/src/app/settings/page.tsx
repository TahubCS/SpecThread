import type { Metadata } from "next";
import { PreferencesForm } from "@/components/preferences-form";
import { getPreferences, getTimeZones } from "@/lib/preference-data";
import { startChoice } from "@/lib/preferences";
import { getTeams } from "@/lib/teams";

export const metadata: Metadata = { title: "Preferences", robots: { index: false, follow: false } };

/**
 * The user's preferences (US-37, ADR-075). Unlike other pages, a failed read shows the error page
 * here, so nobody saves over preferences they couldn't see.
 */
export default async function PreferencesPage() {
  const [preferences, timeZones, teams] = await Promise.all([getPreferences(), getTimeZones(), getTeams()]);
  return (
    <div className="scaffold-page account-page">
      <header className="scaffold-heading">
        <h1>Preferences</h1>
        <p>Choose how SpecThread shows dates, where it opens, and what requirement lists include. They apply on every device.</p>
      </header>
      <PreferencesForm
        initial={{
          theme: preferences.theme, timeZone: preferences.timeZone, start: startChoice(preferences), showArchivedRequirements: preferences.showArchivedRequirements,
          errors: {}, saved: false, updatedAt: preferences.updatedAt, attempt: 0,
        }}
        timeZones={timeZones}
        teams={teams.map(team => ({ id: team.id, name: team.name })).sort((a, b) => a.name.localeCompare(b.name))}
      />
    </div>
  );
}
