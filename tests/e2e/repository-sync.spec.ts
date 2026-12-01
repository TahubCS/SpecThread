import type { Page } from "@playwright/test";
import { activateWithKeyboard, createTestSession, createTestTeam, expect, expectFitsPhone, runTestSql, test } from "./fixtures";
import { githubId } from "../support/github";

// The Repository sync page (ADR-102): what GitHub reported about the connected repository and how
// the background refreshes went, newest first. Records are seeded in the database here; the API
// specs check they are written by real deliveries.
let owner: Awaited<ReturnType<typeof createTestSession>>;
test.use({ signedIn: false });
test.beforeEach(async ({ context }) => {
  owner = await createTestSession("Sync tester");
  await createTestTeam(owner.userId);
  await context.addCookies([owner.cookie]);
});

/** Creates a project with one requirement and returns both IDs. */
async function createProject(page: Page) {
  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill("Checkout");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  const projectId = page.url().split("/").at(-1)!;
  await page.goto(`/projects/${projectId}/requirements/new`);
  await page.getByLabel("Title").fill("Guest checkout");
  await page.getByLabel("Criterion 1", { exact: true }).fill("Done");
  await page.getByRole("button", { name: "Create requirement" }).click();
  await expect(page).toHaveURL(/\/requirements\/[0-9a-f-]{36}$/);
  return { projectId, requirementId: page.url().split("/").at(-1)! };
}

/** Connects a uniquely named repository directly in the database and returns its full name. */
async function connect(projectId: string) {
  const [installationId, repositoryId, name] = [githubId(), githubId(), `sync-${githubId()}`];
  await runTestSql(`INSERT INTO public.project_repositories (project_id,installation_id,repository_id,owner,name,is_private,connected_by)
    VALUES ('${projectId}',${installationId},${repositoryId},'acme','${name}',false,'${owner.userId}')`);
  return `acme/${name}`;
}

test("a member sees what GitHub reported and how each refresh went, newest first, with failures called out", async ({ page }, testInfo) => {
  const { projectId, requirementId } = await createProject(page);
  const repository = await connect(projectId);
  await runTestSql(`INSERT INTO public.repository_sync_events (project_id,occurred_at,kind,github_event,requirement_id,result,refreshes,failure) VALUES
    ('${projectId}', now() - interval '20 days', 'delivery', 'issues', NULL, 'queued', 1, NULL),
    ('${projectId}', now() - interval '3 hours', 'delivery', 'pull_request', NULL, 'queued', 1, NULL),
    ('${projectId}', now() - interval '3 hours' + interval '2 seconds', 'refresh', NULL, '${requirementId}', 'saved', NULL, NULL),
    ('${projectId}', now() - interval '1 hour', 'delivery', 'check_run', NULL, 'received', 0, NULL),
    ('${projectId}', now() - interval '10 minutes', 'refresh', NULL, '${requirementId}', 'failed', NULL, 'unavailable')`);

  // The project overview links to it, and it opens from the keyboard.
  await page.goto(`/projects/${projectId}`);
  await activateWithKeyboard(page.getByRole("link", { name: "Repository sync" }));
  await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/repository/sync$`));
  await expect(page.getByRole("heading", { name: "Repository sync", level: 1 })).toBeVisible();
  await expect(page.getByText(`Last heard from GitHub about ${repository} on`)).toBeVisible();
  await expect(page.getByText("1 refresh failed in the last 24 hours.")).toBeVisible();

  // Records older than 14 days aren't shown.
  const rows = page.getByRole("list", { name: "Sync activity" }).getByRole("listitem");
  await expect(rows).toHaveText([
    /Refresh\s*Guest checkout: Linked evidence couldn't be refreshed: GitHub couldn't be reached or was rate limiting/,
    /From GitHub\s*GitHub reported a change to a check; nothing linked here was affected/,
    /Refresh\s*Guest checkout: Linked evidence refreshed from GitHub/,
    /From GitHub\s*GitHub reported a change to a pull request; 1 requirement queued to refresh/,
  ]);
  await expect(rows.first().getByRole("link", { name: "Guest checkout" })).toHaveAttribute("href", `/projects/${projectId}/requirements/${requirementId}`);
  await page.screenshot({ path: testInfo.outputPath("repository-sync.png"), fullPage: true });
  await expectFitsPhone(page);

  // Repository settings link to it too.
  await page.goto(`/projects/${projectId}/settings/repository`);
  await expect(page.getByRole("link", { name: "See how it stays in sync with GitHub" })).toHaveAttribute("href", `/projects/${projectId}/repository/sync`);
});

test("without a repository, or before GitHub has sent anything, the page says so", async ({ page }) => {
  const { projectId } = await createProject(page);
  await page.goto(`/projects/${projectId}`);
  await expect(page.getByRole("link", { name: "Repository sync" })).toHaveCount(0);
  await page.goto(`/projects/${projectId}/repository/sync`);
  await expect(page.getByText("No GitHub repository is connected to this project.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Connect a repository" })).toHaveAttribute("href", `/projects/${projectId}/settings/repository`);

  const repository = await connect(projectId);
  await page.reload();
  await expect(page.getByText(`SpecThread hasn't heard from GitHub about ${repository} in the last 14 days.`)).toBeVisible();
  await expect(page.getByText("Nothing has been recorded in the last 14 days.")).toBeVisible();
  await expect(page.getByText(/failed in the last 24 hours/)).toHaveCount(0);
});
