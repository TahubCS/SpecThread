import { randomUUID } from "node:crypto";
import { createTestSession, createTestTeam, expect, runTestSql, test } from "./fixtures";
import { clearApiFaults, failApi } from "../support/api-faults";

// US-44 (ADR-074). Each test signs in as its own new user, so the checklist reflects only their data.
let user: Awaited<ReturnType<typeof createTestSession>>;
test.use({ signedIn: false });
test.beforeEach(async ({ context }) => {
  user = await createTestSession("Setup tester");
  await context.addCookies([user.cookie]);
});
test.afterEach(() => clearApiFaults(user.userId));

/** Connects a project to a repository directly in the test database. */
async function connectRepository(projectId: string, name: string) {
  const githubId = Math.floor(Math.random() * 1_000_000_000) + 1;
  await runTestSql(`INSERT INTO public.project_repositories (project_id,installation_id,repository_id,owner,name,is_private,connected_by)
    VALUES ('${projectId}',${githubId},${githubId + 1},'acme','${name}',false,'${user.userId}')`);
}

test("the checklist follows the user's real progress from a team to a first requirement", async ({ page }, testInfo) => {
  await createTestTeam(user.userId, "Product");
  await page.goto("/welcome");
  await expect(page.getByRole("heading", { name: "Welcome to SpecThread", level: 1 })).toBeVisible();
  const steps = page.getByRole("list", { name: "Getting started steps" }).getByRole("listitem");
  await expect(page.getByText("1 of 4 steps done")).toBeVisible();
  await expect(steps.nth(0)).toContainText("Join a team");
  await expect(steps.nth(0)).toContainText("Done");
  await expect(steps.nth(1)).toContainText("Not done");
  await expect(steps.nth(3).getByRole("link", { name: "Create a project first" })).toHaveAttribute("href", "/onboarding/project");
  await page.screenshot({ path: testInfo.outputPath("welcome-start.png"), fullPage: true });

  // The project step opens the existing create-project form.
  await steps.nth(1).getByRole("link", { name: "Create a project" }).click();
  await expect(page).toHaveURL(/\/onboarding\/project$/);
  await page.getByLabel("Project name").fill("Checkout");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  const projectId = page.url().split("/").at(-1)!;

  await page.goto("/welcome");
  await expect(page.getByText("2 of 4 steps done")).toBeVisible();
  await expect(steps.nth(3).getByRole("link", { name: "Write a requirement" }))
    .toHaveAttribute("href", `/projects/${projectId}/requirements/new`);

  await connectRepository(projectId, "checkout");
  await page.reload();
  await expect(page.getByText("3 of 4 steps done")).toBeVisible();
  await expect(steps.nth(2)).toContainText("Done");

  await runTestSql(`INSERT INTO public.requirements (project_id,title,description,created_by,updated_at)
    VALUES ('${projectId}','Guest checkout','','${user.userId}',now())`);
  await page.reload();
  await expect(page.getByText("4 of 4 steps done")).toBeVisible();
  await expect(page.getByText("You're set up.")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("welcome-done.png"), fullPage: true });
});

test("repository setup lists active projects, marks connected ones, and opens repository settings", async ({ page }) => {
  const own = await createTestTeam(user.userId, "Product");
  const other = await createTestSession("Another owner");
  const foreign = await createTestTeam(other.userId, "Agency");
  await runTestSql(`INSERT INTO public.team_members (team_id,user_id,role) VALUES ('${foreign}','${user.userId}','member')`);
  const [checkout, billing, site, legacy] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  await runTestSql(`INSERT INTO public.projects (id,name,owner_user_id,team_id,archived_at) VALUES
    ('${checkout}','Checkout','${user.userId}','${own}',NULL),
    ('${billing}','Billing','${user.userId}','${own}',NULL),
    ('${site}','Site','${other.userId}','${foreign}',NULL),
    ('${legacy}','Legacy','${user.userId}','${own}',now())`);
  await connectRepository(checkout, "checkout");

  await page.goto("/onboarding/repository");
  const rows = page.getByRole("list", { name: "Projects to connect" }).getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Billing");
  await expect(rows.nth(0)).toContainText("Not connected");
  await expect(rows.nth(1)).toContainText("Connected to acme/checkout");
  await expect(rows.nth(1).getByText("Connected", { exact: true })).toBeVisible();
  await expect(rows.nth(2)).toContainText("Site");
  await expect(rows.nth(2)).toContainText("only the team Owner or an Admin can connect it");
  await expect(page.getByText("Legacy")).toHaveCount(0);

  await rows.nth(0).getByRole("link", { name: "Repository settings for Billing" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${billing}/settings/repository$`));
});

test("project setup tells someone who manages no team who can create a project", async ({ page }) => {
  const other = await createTestSession("Team owner");
  const team = await createTestTeam(other.userId, "Agency");
  await runTestSql(`INSERT INTO public.team_members (team_id,user_id,role) VALUES ('${team}','${user.userId}','member')`);
  await page.goto("/onboarding/project");
  await expect(page.getByText("Only a team's Owner or an Admin can create a project")).toBeVisible();
  await expect(page.getByLabel("Project name")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Create a team" })).toHaveAttribute("href", "/teams/new");
});

test("a repository that can't be read is reported, not counted, and the pages fit a narrow screen", async ({ page }, testInfo) => {
  const team = await createTestTeam(user.userId, "Product");
  const id = randomUUID();
  await runTestSql(`INSERT INTO public.projects (id,name,owner_user_id,team_id) VALUES ('${id}','Checkout','${user.userId}','${team}')`);
  await failApi(user.userId, { method: "GET", path: `^/projects/${id}/repository$`, status: 500 });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/welcome");
  const steps = page.getByRole("list", { name: "Getting started steps" }).getByRole("listitem");
  await expect(steps.nth(2)).toContainText("Couldn't be checked");
  await expect(page.getByText("2 of 4 steps done")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("welcome-mobile.png"), fullPage: true });

  await page.goto("/onboarding/repository");
  await expect(page.getByRole("list", { name: "Projects to connect" })).toContainText("Couldn't be checked");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
