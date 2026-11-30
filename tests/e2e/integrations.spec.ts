import { randomUUID } from "node:crypto";
import { createTestSession, createTestTeam, expect, runTestSql, test } from "./fixtures";
import { clearApiFaults, failApi } from "../support/api-faults";

// US-42 (ADR-073). Each test signs in as its own new user with their own teams and projects.
let user: Awaited<ReturnType<typeof createTestSession>>;
test.use({ signedIn: false });
test.beforeEach(async ({ context }) => {
  user = await createTestSession("Integrations tester");
  await context.addCookies([user.cookie]);
});
test.afterEach(() => clearApiFaults(user.userId));

/** Adds a project to a team directly in the test database and returns its ID. */
async function seedProject(teamId: string, name: string, options: { archived?: boolean; repository?: string } = {}) {
  const id = randomUUID();
  await runTestSql(`INSERT INTO public.projects (id,name,owner_user_id,team_id,archived_at)
    VALUES ('${id}','${name}','${user.userId}','${teamId}',${options.archived ? "now()" : "NULL"})`);
  if (options.repository) {
    const [owner, repo] = options.repository.split("/");
    const githubId = Math.floor(Math.random() * 1_000_000_000) + 1;
    await runTestSql(`INSERT INTO public.project_repositories (project_id,installation_id,repository_id,owner,name,is_private,connected_by)
      VALUES ('${id}',${githubId},${githubId + 1},'${owner}','${repo}',false,'${user.userId}')`);
  }
  return id;
}

test("projects are listed by team with their repository, archived ones marked, and nothing can be changed here", async ({ page }, testInfo) => {
  const product = await createTestTeam(user.userId, "Product");
  const agency = await createTestTeam(user.userId, "Agency");
  const checkout = await seedProject(product, "Checkout", { repository: "acme/checkout" });
  await seedProject(product, "Billing");
  await seedProject(product, "Legacy", { archived: true, repository: "acme/legacy" });
  await seedProject(agency, "Client site", { repository: "agency/site" });

  await page.goto("/settings/integrations");
  await expect(page.getByRole("heading", { name: "Integrations", level: 1 })).toBeVisible();
  const github = page.getByRole("region", { name: "GitHub" });
  await expect(github.getByText("Not linked")).toBeVisible();
  await expect(github.getByRole("link", { name: "Link it on Account" })).toHaveAttribute("href", "/settings/account");
  await expect(github.getByText("2 of 3 active projects connected")).toBeVisible();

  // Teams by name, then active projects by name before archived ones.
  await expect(github.getByRole("heading", { level: 3 })).toHaveText(["Agency", "Product"]);
  const productRows = github.getByRole("list", { name: "Product repositories" }).getByRole("listitem");
  await expect(productRows).toHaveCount(3);
  await expect(productRows.nth(0)).toContainText("Billing");
  await expect(productRows.nth(0)).toContainText("Not connected");
  await expect(productRows.nth(1)).toContainText("Checkout");
  await expect(productRows.nth(1)).toContainText("acme/checkout");
  await expect(productRows.nth(2)).toContainText("Legacy");
  await expect(productRows.nth(2).getByText("Archived")).toBeVisible();
  await expect(productRows.nth(2)).toContainText("acme/legacy");
  await expect(github.getByRole("list", { name: "Agency repositories" })).toContainText("agency/site");
  await expect(productRows.nth(1).getByRole("link", { name: "Repository settings for Checkout" }))
    .toHaveAttribute("href", `/projects/${checkout}/settings/repository`);

  // Read-only: no buttons or form fields anywhere on the page.
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("main").locator("form, input, select, textarea")).toHaveCount(0);

  for (const service of ["Atlassian (Jira)", "GitLab"]) {
    const card = page.getByRole("region", { name: service });
    await expect(card.getByText("Not available yet")).toBeVisible();
    await expect(card.getByRole("link")).toHaveCount(0);
  }
  await page.screenshot({ path: testInfo.outputPath("integrations.png"), fullPage: true });

  await productRows.nth(1).getByRole("link", { name: "Repository settings for Checkout" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${checkout}/settings/repository$`));
});

test("a linked GitHub sign-in is shown, and a user without projects is pointed to project setup", async ({ page }) => {
  await createTestTeam(user.userId, "Solo");
  await runTestSql(`INSERT INTO public.account (id,"accountId","providerId","userId","createdAt","updatedAt")
    VALUES ('${randomUUID()}','gh-${randomUUID()}','github','${user.userId}',now(),now())`);

  await page.goto("/settings/integrations");
  const github = page.getByRole("region", { name: "GitHub" });
  await expect(github.getByRole("definition").first()).toHaveText(/^Linked Manage on Account$/);
  await expect(github.getByRole("link", { name: "Manage on Account" })).toBeVisible();
  await expect(github.getByText("No active projects")).toBeVisible();
  await expect(github.getByText("You have no projects yet.")).toBeVisible();
  await expect(github.getByRole("link", { name: "Set up a project" })).toHaveAttribute("href", "/onboarding/project");
});

test("a repository that can't be read is said so for that project only", async ({ page }) => {
  const team = await createTestTeam(user.userId, "Product");
  const broken = await seedProject(team, "Broken", { repository: "acme/broken" });
  await seedProject(team, "Fine", { repository: "acme/fine" });
  await failApi(user.userId, { method: "GET", path: `^/projects/${broken}/repository$`, status: 500 });

  await page.goto("/settings/integrations");
  const rows = page.getByRole("list", { name: "Product repositories" }).getByRole("listitem");
  await expect(rows.nth(0)).toContainText("Couldn't be read");
  await expect(rows.nth(0)).not.toContainText("acme/broken");
  await expect(rows.nth(1)).toContainText("acme/fine");
});

test("the project list failing shows the error page, and the overview fits a narrow screen", async ({ page }, testInfo) => {
  const team = await createTestTeam(user.userId, "Product");
  await seedProject(team, "A project with a fairly long name to wrap", { repository: "an-organization-name/a-repository-name" });
  await failApi(user.userId, { method: "GET", path: "^/projects$", status: 500 });
  await page.goto("/settings/integrations");
  await expect(page.getByRole("heading", { name: "Page unavailable" })).toBeVisible();
  await clearApiFaults(user.userId);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings/integrations");
  await expect(page.getByText("an-organization-name/a-repository-name")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("integrations-mobile.png"), fullPage: true });
});
