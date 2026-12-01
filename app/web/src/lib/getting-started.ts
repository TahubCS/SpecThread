/**
 * The getting-started checklist (US-44, ADR-074), worked out from the user's current data.
 * Nothing about it is stored: a step is done when the data says so, and undone if that changes.
 */

/** What the checklist needs to know. `connected` is null when no repository could be read. */
export type SetupFacts = {
  teams: number;
  projects: number;
  connected: number | null;
  requirements: number;
  /** The first active project by name, where a first requirement is written. */
  firstProjectId: string | null;
};

export type SetupStep = {
  key: "team" | "project" | "repository" | "requirement";
  title: string;
  text: string;
  /** null when it couldn't be checked. */
  done: boolean | null;
  href: string;
  action: string;
};

/** The four steps, in the order a new tech lead takes them. */
export function setupSteps(facts: SetupFacts): SetupStep[] {
  const requirementHref = facts.firstProjectId ? `/projects/${facts.firstProjectId}/requirements/new` : "/onboarding/project";
  return [
    {
      key: "team", title: "Join a team", done: facts.teams > 0,
      text: "Every project belongs to a team, and team members share its projects.",
      href: facts.teams > 0 ? "/teams" : "/teams/new", action: facts.teams > 0 ? "See your teams" : "Create a team",
    },
    {
      key: "project", title: "Create a project", done: facts.projects > 0,
      text: "A project holds the requirements you want to trace.",
      href: "/onboarding/project", action: facts.projects > 0 ? "Create another project" : "Create a project",
    },
    {
      key: "repository", title: "Connect a GitHub repository", done: facts.connected === null ? null : facts.connected > 0,
      text: "SpecThread reads issues, pull requests, commits, and checks from the repository a project connects.",
      href: "/onboarding/repository", action: "Choose a project",
    },
    {
      key: "requirement", title: "Write a first requirement", done: facts.requirements > 0,
      text: "Give it testable acceptance criteria, so the team agrees on what done means.",
      href: requirementHref, action: facts.firstProjectId ? "Write a requirement" : "Create a project first",
    },
  ];
}

/** How many steps are done, such as "2 of 4 steps done". Steps that couldn't be checked count as not done. */
/**
 * The checklist's facts from what loadSetup read: a repository that couldn't be read leaves
 * "connected" unknown when no other project shows one, and a first requirement goes in the first
 * project the user can edit.
 */
export function setupFactsOf({ teams, projects, requirements }: {
  teams: readonly unknown[];
  projects: readonly { id: string; teamRole: string; repository: string | null }[];
  requirements: number;
}): SetupFacts {
  const readable = projects.filter(project => project.repository !== "unreadable");
  const connected = readable.filter(project => project.repository !== null).length;
  return {
    teams: teams.length,
    projects: projects.length,
    connected: connected === 0 && readable.length < projects.length ? null : connected,
    requirements,
    firstProjectId: projects.find(project => project.teamRole !== "reviewer" && project.teamRole !== "observer")?.id ?? null,
  };
}

export function progressText(steps: readonly SetupStep[]): string {
  return `${steps.filter(step => step.done === true).length} of ${steps.length} steps done`;
}

/**
 * Adds up the active requirement counts in a `/projects` response. Throws when a project has no
 * usable count, so a bad response never reads as "no requirements".
 */
export function totalRequirements(value: unknown): number {
  if (!Array.isArray(value)) throw new Error("The API returned an unexpected project list.");
  return value.reduce((total: number, item: unknown) => {
    const count = (item as { requirementCount?: unknown } | null)?.requirementCount;
    if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) {
      throw new Error("The API returned an unexpected project.");
    }
    return total + count;
  }, 0);
}
