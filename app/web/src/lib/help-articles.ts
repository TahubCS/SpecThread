import { GLOSSARY, GLOSSARY_ORDER } from "./glossary";

/**
 * Help articles (US-36, ADR-079): short guides to the main SpecThread tasks, written as plain
 * content here so they need no new dependency. They use the product's own words (PROJECT.md:
 * Linked, Check passed, Evidence complete, Accepted) and never claim that evidence proves code
 * correct (ADR-004). The Glossary article is built from lib/glossary.ts, so each term is defined
 * in one place.
 */

export type HelpSection = { heading: string; paragraphs: string[] };
export type HelpLink = { href: string; label: string };
export type HelpArticle = {
  slug: string;
  title: string;
  summary: string;
  sections: HelpSection[];
  related: HelpLink[];
};

const glossary: HelpArticle = {
  slug: "glossary",
  title: "Glossary",
  summary: "Plain-language meanings of the technical words and status labels you see on a requirement.",
  sections: [
    {
      heading: "GitHub words",
      paragraphs: GLOSSARY_ORDER.slice(0, 6).map(term => `${GLOSSARY[term].term}: ${GLOSSARY[term].text}`),
    },
    {
      heading: "SpecThread's labels",
      paragraphs: GLOSSARY_ORDER.slice(6).map(term => `${GLOSSARY[term].term}: ${GLOSSARY[term].text}`),
    },
  ],
  related: [{ href: "/help/evidence-complete", label: "What \"Evidence complete\" means" }],
};

export const HELP_ARTICLES: readonly HelpArticle[] = [
  {
    slug: "getting-started",
    title: "Getting started: team, project, and repository",
    summary: "Create or join a team, create a project in it, and connect the GitHub repository that supplies evidence.",
    sections: [
      {
        heading: "Your team",
        paragraphs: [
          "Everything in SpecThread belongs to a team. The first time you sign in, you name your first team and become its Owner, or you accept an invitation and join someone else's team instead.",
          "Every member of a team can open all of the team's projects. What each person can change depends on their role; see Team roles and permissions.",
        ],
      },
      {
        heading: "Your first project",
        paragraphs: [
          "A project holds the requirements you want to trace. Only a team's Owner or an Admin can create one: open Projects and choose New project, then pick the team it belongs to.",
        ],
      },
      {
        heading: "Connecting a repository",
        paragraphs: [
          "Each project connects one GitHub repository through the SpecThread GitHub App. The Owner or an Admin opens the project's Settings, then GitHub repository, and chooses a repository GitHub shows them.",
          "Connecting needs a linked GitHub sign-in. If you signed in with email or Google, link GitHub first on Settings, Account.",
        ],
      },
    ],
    related: [{ href: "/help/team-roles", label: "Team roles and permissions" }, { href: "/projects/new", label: "Create a project" }],
  },
  {
    slug: "writing-requirements",
    title: "Writing requirements and acceptance criteria",
    summary: "Give each requirement a clear title and testable acceptance criteria, so everyone agrees what done means.",
    sections: [
      {
        heading: "What a requirement needs",
        paragraphs: [
          "A requirement has a title, an optional description, and at least one acceptance criterion. It can't be saved without both a title and a criterion.",
          "Write each criterion as something a person could check, such as \"A guest can pay without creating an account\". Each one is stored and shown as its own item, up to 50, and you can move them up and down.",
        ],
      },
      {
        heading: "More you can add",
        paragraphs: [
          "Link up to 20 of the project's documents that the requirement comes from, give it one milestone or sprint label, and mark it as a follow-up of another requirement.",
        ],
      },
      {
        heading: "Changing and archiving",
        paragraphs: [
          "Every save keeps who made it and when, and each change to the criteria is kept as a version. If someone has already accepted the requirement, SpecThread warns you before you change its criteria, because the change asks for a new review.",
          "Archiving hides a requirement from the list but keeps it readable. An archived requirement can't be edited or reviewed until it is restored.",
        ],
      },
    ],
    related: [{ href: "/help/reviewing", label: "Reviewing and decisions" }],
  },
  {
    slug: "linking-evidence",
    title: "Linking evidence and suggestions",
    summary: "Link the issues, pull requests, commits, and releases that implement a requirement, and confirm suggested links.",
    sections: [
      {
        heading: "Linking work",
        paragraphs: [
          "On a requirement, link an issue, pull request, commit, or release from the project's repository by its number, its address, or words from its title. Each link shows the item's title, state, and author, and records who linked it and when. A requirement holds up to 50 links.",
          "Refresh reads the current state from GitHub again, including check results. Removing a link is recorded too.",
        ],
      },
      {
        heading: "Suggested links",
        paragraphs: [
          "When a pull request says it closes a linked issue, for example \"Closes #184\", SpecThread offers it as Suggested. A suggestion is not evidence until someone confirms it, and confirming or rejecting it is recorded with who and when.",
        ],
      },
      {
        heading: "Fixing a wrong link",
        paragraphs: [
          "If a pull request was linked to the wrong requirement, move it to the right one. Both requirements' histories show the move, who made it, and when.",
        ],
      },
    ],
    related: [{ href: "/help/evidence-complete", label: "What \"Evidence complete\" means" }, { href: "/help/glossary", label: "Glossary" }],
  },
  {
    slug: "evidence-complete",
    title: "What \"Evidence complete\" means",
    summary: "The team's fixed rule for when a requirement's evidence is complete, and what it does not mean.",
    sections: [
      {
        heading: "The rule",
        paragraphs: [
          "A requirement is Evidence complete when an issue is linked, a merged pull request is linked, the checks on the final commit of every merged pull request could be read with at least one passed and none failed, running, or cancelled, and every merged pull request is included in a linked release or in a release recorded for the project.",
          "Only each check's newest run counts; earlier runs that a re-run replaced stay visible as history. Linked commits and unmerged pull requests neither count toward the rule nor block it.",
        ],
      },
      {
        heading: "When something is missing",
        paragraphs: [
          "A requirement that isn't Evidence complete says which part is missing, so you know what to link or wait for.",
        ],
      },
      {
        heading: "What it does not mean",
        paragraphs: [
          "Evidence complete is shown separately from Accepted. It says the agreed evidence exists, not that a person has approved the requirement, and passing checks are evidence, not a guarantee that every situation works.",
        ],
      },
    ],
    related: [{ href: "/help/linking-evidence", label: "Linking evidence and suggestions" }, { href: "/help/releases", label: "Releases and deployments" }],
  },
  {
    slug: "reviewing",
    title: "Reviewing and decisions",
    summary: "Accept a requirement, reject it, or request more evidence, with a note that says why.",
    sections: [
      {
        heading: "Recording a decision",
        paragraphs: [
          "Open the requirement and choose Accept, Reject, or Request more evidence. Rejecting or requesting more evidence needs a note saying why. Each decision keeps who made it, when, the version of the criteria it was made on, and the evidence links at that moment.",
          "Owners, Admins, Members, and Reviewers record decisions, and the requirement's author may decide on their own requirement. Observers read decisions but can't record them.",
        ],
      },
      {
        heading: "When a decision is out of date",
        paragraphs: [
          "If the requirement is edited or its evidence links change after a decision, the decision is marked as needing a new review. Earlier decisions stay readable on the requirement's History page.",
        ],
      },
      {
        heading: "The evidence thread and comments",
        paragraphs: [
          "The evidence thread lists the acceptance criteria first, then every event in time order, oldest first, with what happened, who did it, and when. Any team member, Observers included, can ask a question in the requirement's comments without changing its status.",
        ],
      },
    ],
    related: [{ href: "/help/team-roles", label: "Team roles and permissions" }, { href: "/help/evidence-complete", label: "What \"Evidence complete\" means" }],
  },
  {
    slug: "team-roles",
    title: "Team roles and permissions",
    summary: "What Owners, Admins, Members, Reviewers, and Observers can read and change.",
    sections: [
      {
        heading: "Everyone in the team",
        paragraphs: [
          "Every member reads the team's projects, requirements, evidence, documents, decisions, and members, and can take part in a requirement's comments.",
        ],
      },
      {
        heading: "Each role",
        paragraphs: [
          "Owner: one per team. Everything an Admin can do, plus inviting Admins, appointing and removing them, and transferring ownership.",
          "Admin: manages the team's settings and projects, creates and archives projects, connects repositories, and invites Members, Reviewers, and Observers.",
          "Member: creates and edits requirements, links evidence, uploads documents, and records decisions.",
          "Reviewer: reads everything and records decisions, but can't edit requirements or links. Suited to a client signing off a milestone.",
          "Observer: reads everything and comments, but can't change requirements, links, or decisions. Suited to an instructor checking progress.",
        ],
      },
      {
        heading: "Joining a team",
        paragraphs: [
          "People join only by accepting an invitation, sent by email with a link that can also be copied. Invitations expire after seven days.",
        ],
      },
    ],
    related: [{ href: "/help/getting-started", label: "Getting started" }],
  },
  {
    slug: "releases",
    title: "Releases and deployments",
    summary: "Record where and when a release was deployed, and see which requirements it includes.",
    sections: [
      {
        heading: "Recording a release",
        paragraphs: [
          "On a project's Releases tab, an Owner, Admin, or Member records a published GitHub release by its tag, with the environment it went to (Production, Staging, Test, or your own name) and the date it was deployed, which can't be later than tomorrow. The same tag can be recorded once per environment.",
          "The record shows who added it. Records can't be edited or removed.",
        ],
      },
      {
        heading: "Which requirements it includes",
        paragraphs: [
          "SpecThread asks GitHub which of the project's linked commits and merged pull requests are in the release's history. Each requirement it includes shows the deployment on its page.",
          "Work linked later, and pull requests merged later, are compared with each recorded release as soon as they are linked or refreshed. Compare again asks GitHub about every linked change at once.",
        ],
      },
      {
        heading: "Releases and Evidence complete",
        paragraphs: [
          "A release recorded for the project counts toward the release part of Evidence complete for every merged pull request it includes, in any environment.",
        ],
      },
    ],
    related: [{ href: "/help/evidence-complete", label: "What \"Evidence complete\" means" }],
  },
  glossary,
];

/** The article at a readable address, or undefined for an unknown one. */
export function findArticle(slug: string): HelpArticle | undefined {
  return HELP_ARTICLES.find(article => article.slug === slug);
}

/** Articles whose title or summary contains every word of the query, case-insensitively. An empty query matches all. */
export function searchArticles(query: string, articles: readonly HelpArticle[] = HELP_ARTICLES): HelpArticle[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return articles.filter(article => {
    const text = `${article.title} ${article.summary}`.toLowerCase();
    return words.every(word => text.includes(word));
  });
}
