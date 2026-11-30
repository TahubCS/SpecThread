import Link from "next/link";
import { getTeamProjects } from "@/lib/team-projects";
import { getTeam } from "@/lib/teams";
import { TeamProjectTable } from "@/components/teams/team-project-table";
import { getTimeZone } from "@/lib/preference-data";
import styles from "@/components/teams/teams.module.css";
import { canManageTeam } from "@/lib/team-types";

export default async function Page({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const [team, projects] = await Promise.all([getTeam(teamId), getTeamProjects(teamId)]);
  return (
    <div className={styles.sectionContent}>
      <header className={styles.header}>
        <h1>Projects</h1>
        {canManageTeam(team.role) && <Link href={`/projects/new?team=${teamId}`} className={styles.secondary}>New project</Link>}
        <Link href={`/teams/${teamId}/archive`} className={styles.secondary}>Open archive</Link>
      </header>
      <TeamProjectTable projects={projects} teamName={team.name} timeZone={await getTimeZone()} />
    </div>
  );
}
