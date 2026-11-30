import type { ReactNode } from "react";
import { TimeZoneProvider } from "@/components/time-zone";
import { getTimeZone } from "@/lib/preference-data";
import { getTeam } from "@/lib/teams";
import { TeamTabs } from "@/components/teams/team-tabs";
import { TeamHeader } from "@/components/teams/team-header";
import styles from "@/components/teams/teams.module.css";

/** Every team section verifies real membership through the C# API. */
export default async function TeamLayout({ children, params }: { children: ReactNode; params: Promise<{ teamId: string }> }) {
  const [team, timeZone] = await Promise.all([getTeam((await params).teamId), getTimeZone()]);
  return <section className={styles.teamPage} aria-label={team.name + " team"}>
    <TeamHeader team={team} />
    <TeamTabs teamId={team.id} />
    <TimeZoneProvider timeZone={timeZone}>{children}</TimeZoneProvider>
  </section>;
}
