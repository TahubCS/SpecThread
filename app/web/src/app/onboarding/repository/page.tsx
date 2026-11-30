import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/app/welcome/getting-started.module.css";
import { loadSetup } from "@/lib/getting-started-data";
import { canManageProject } from "@/lib/projects";

export const metadata: Metadata = { title: "Repository setup" };

/**
 * The repository step of getting started (US-44): the user's active projects, each opening its
 * repository settings, where the team's Owner or an Admin connects it. Connected ones are marked.
 */
export default async function RepositorySetupPage() {
  const { projects } = await loadSetup("/onboarding/repository");
  return (
    <div className="scaffold-page account-page">
      <header className="scaffold-heading">
        <h1>Connect a repository</h1>
        <p>Choose a project. Its repository settings connect one GitHub repository through the SpecThread GitHub App.</p>
      </header>
      {projects.length === 0 ? (
        <p className="notice">You have no projects yet. <Link href="/onboarding/project">Create a project</Link> first.</p>
      ) : (
        <section className="panel stack" aria-labelledby="projects-heading">
          <h2 id="projects-heading">Your projects</h2>
          <ul className="method-list" aria-label="Projects to connect">
            {projects.map(project => (
              <li key={project.id}>
                <span className={styles.step}>
                  <strong>{project.name} <span className="muted">· {project.teamName}</span></strong>
                  <span className="muted">
                    {project.repository === "unreadable" ? "Couldn't be checked"
                      : project.repository ? `Connected to ${project.repository}` : "Not connected"}
                    {!canManageProject(project) && !project.repository && " · only the team Owner or an Admin can connect it"}
                  </span>
                  {typeof project.repository === "string" && project.repository !== "unreadable" && <span className={`badge ${styles.done}`}>Connected</span>}
                </span>
                <Link className={styles.link} href={`/projects/${project.id}/settings/repository`}
                  aria-label={`Repository settings for ${project.name}`}>Repository settings</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="muted"><Link className={styles.link} href="/welcome">Back to getting started</Link></p>
    </div>
  );
}
