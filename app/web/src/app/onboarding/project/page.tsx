import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/app/welcome/getting-started.module.css";
import { ProjectForm } from "@/components/project-form";
import { getTeams } from "@/lib/teams";
import { canManageTeam } from "@/lib/team-types";

export const metadata: Metadata = { title: "Project setup" };

/**
 * The project step of getting started (US-44): the same create-project form as /projects/new, for
 * the teams the user owns or administers. Anyone else is told who can create one.
 */
export default async function ProjectSetupPage() {
  const teams = (await getTeams()).filter(team => canManageTeam(team.role)).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <section className="scaffold-page" aria-labelledby="page-title">
      <header className="scaffold-heading">
        <h1 id="page-title">Create a project</h1>
        <p>A project holds the requirements you want to trace. It belongs to one team, and every member of that team can open it.</p>
      </header>
      {teams.length > 0
        ? <ProjectForm teams={teams.map(team => ({ id: team.id, name: team.name }))} initialTeamId={teams[0].id} />
        : (
          <p className="notice">
            Only a team&apos;s Owner or an Admin can create a project, and you don&apos;t own or administer a team.
            {" "}<Link href="/teams/new">Create a team</Link> or ask a team Owner for the Admin role.
          </p>
        )}
      <p className="muted"><Link className={styles.link} href="/welcome">Back to getting started</Link></p>
    </section>
  );
}
