import type { Metadata } from "next";
import Link from "next/link";
import { loadIntegrations } from "@/lib/integration-data";
import { connectionSummary, groupIntegrationProjects, PLANNED_INTEGRATIONS, type RepositoryState } from "@/lib/integrations";

export const metadata: Metadata = { title: "Integrations", robots: { index: false, follow: false } };

function repositoryText(repository: RepositoryState) {
  if (repository.state === "connected") return repository.fullName;
  if (repository.state === "none") return "Not connected";
  return "Couldn't be read. Open the project to try again.";
}

/**
 * A read-only overview of the user's outside services (US-42, ADR-073): their GitHub sign-in and
 * the repository each of their projects is connected to, grouped by team. Linking GitHub stays on
 * Account and connecting a repository stays in each project's settings. Atlassian and GitLab are
 * listed as not available.
 */
export default async function IntegrationsPage() {
  const { gitHubLinked, gitHubEnabled, projects } = await loadIntegrations();
  const teams = groupIntegrationProjects(projects);
  return (
    <div className="scaffold-page account-page">
      <header className="scaffold-heading">
        <h1>Integrations</h1>
        <p>See how your account and projects connect to outside services.</p>
      </header>

      <section className="panel stack" aria-labelledby="github-heading">
        <h2 id="github-heading">GitHub</h2>
        <p className="muted">Each project connects one GitHub repository through the SpecThread GitHub App. This page only shows the connections.</p>
        <dl className="details">
          <dt>Your GitHub sign-in</dt>
          <dd>
            {gitHubLinked ? "Linked" : gitHubEnabled ? "Not linked" : "Not available in this deployment"}
            {" "}<Link className="text-link" href="/settings/account">{gitHubLinked ? "Manage on Account" : "Link it on Account"}</Link>
          </dd>
          <dt>Repositories</dt>
          <dd>{connectionSummary(projects)}</dd>
        </dl>
        {!gitHubLinked && <p className="muted">An Owner or Admin needs a linked GitHub sign-in to connect a repository.</p>}
        {teams.length === 0 ? (
          <p className="notice">You have no projects yet. <Link href="/onboarding/project">Set up a project</Link> to connect a repository.</p>
        ) : teams.map(team => (
          <section key={team.teamId} aria-labelledby={`team-${team.teamId}`}>
            <h3 id={`team-${team.teamId}`} className="integration-team">{team.teamName}</h3>
            <ul className="method-list" aria-label={`${team.teamName} repositories`}>
              {team.projects.map(project => (
                <li key={project.id}>
                  <span className="integration-row">
                    <strong>
                      <Link href={`/projects/${project.id}`}>{project.name}</Link>
                      {project.archived && <> <span className="badge">Archived</span></>}
                    </strong>
                    <span className="muted">{repositoryText(project.repository)}</span>
                  </span>
                  <Link className="text-link" href={`/projects/${project.id}/settings/repository`}
                    aria-label={`Repository settings for ${project.name}`}>Repository settings</Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </section>

      {PLANNED_INTEGRATIONS.map(service => (
        <section key={service.name} className="panel stack" aria-label={service.name}>
          <h2>{service.name} <span className="badge">Not available yet</span></h2>
          <p className="muted">{service.text}</p>
        </section>
      ))}
    </div>
  );
}
