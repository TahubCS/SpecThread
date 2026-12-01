import type { Page } from "@playwright/test";
import { activateWithKeyboard, addTestTeamMember, createTestSession, createTestTeam, expect, expectFitsPhone, runTestSql, test } from "./fixtures";
import { githubId, setGitHubItems, setGitHubUser, type FakeItem } from "../support/github";

// The Unlinked activity page (US-54, ADR-087): recent issues and pull requests no active requirement
// links, linked from the page itself. GitHub is a local stand-in; each test connects a repository
// with its own name, because GitHub's search finds a repository by name.
let owner: Awaited<ReturnType<typeof createTestSession>>;
test.use({ signedIn: false });
test.beforeEach(async ({ context }) => {
  owner = await createTestSession("Unlinked tester");
  await createTestTeam(owner.userId);
  await context.addCookies([owner.cookie]);
});

const item = (number: number, title: string, updated: string, extra: Partial<FakeItem> = {}): FakeItem =>
  ({ number, title, state: "open", user: "ada", created_at: "2026-09-01T10:00:00Z", updated_at: updated, ...extra });

/** Creates a project with requirements of these titles and returns its ID. */
async function createProject(page: Page, titles: string[]) {
  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill("Checkout");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  const projectId = page.url().split("/").at(-1)!;
  for (const title of titles) {
    await page.goto(`/projects/${projectId}/requirements/new`);
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Criterion 1", { exact: true }).fill("Done");
    await page.getByRole("button", { name: "Create requirement" }).click();
    await expect(page).toHaveURL(/\/requirements\/[0-9a-f-]{36}$/);
  }
  return projectId;
}

/** Connects a uniquely named repository GitHub knows with these items, directly in the database. */
async function connect(projectId: string, items: FakeItem[], appInstalled = true) {
  const [installationId, repositoryId, name] = [githubId(), githubId(), `unlinked-${githubId()}`];
  await setGitHubUser(`seed-${installationId}`, [{ id: installationId, appInstalled, repositories: [{ id: repositoryId, owner: "acme", name }] }]);
  await setGitHubItems(repositoryId, items);
  await runTestSql(`INSERT INTO public.project_repositories (project_id,installation_id,repository_id,owner,name,is_private,connected_by)
    VALUES ('${projectId}',${installationId},${repositoryId},'acme','${name}',false,'${owner.userId}')`);
  return name;
}

const rows = (page: Page) => page.getByRole("list", { name: "Unlinked issues and pull requests" }).getByRole("listitem");

test("a member sees recent unlinked issues and pull requests and links one to a requirement", async ({ page }, testInfo) => {
  const projectId = await createProject(page, ["Saved carts", "Guest checkout"]);
  const name = await connect(projectId, [
    item(4, "Guests cannot pay", "2026-09-03T10:00:00Z"),
    item(7, "Refactor cart", "2026-09-09T10:00:00Z", { pull: true, user: "grace" }),
    item(9, "Add guest checkout", "2026-09-07T10:00:00Z", { pull: true, merged: true, state: "closed", closed_at: "2026-09-07T10:00:00Z" }),
  ]);
  await page.goto(`/projects/${projectId}`);
  await page.getByRole("link", { name: "Unlinked GitHub activity" }).click();
  await expect(page).toHaveURL(`/projects/${projectId}/repository/unlinked`);
  await expect(page.getByRole("heading", { name: "Unlinked activity", level: 1 })).toBeVisible();
  await expect(page.getByText(`3 of the 3 most recently updated issues and pull requests are not linked to any active requirement. In acme/${name}.`)).toBeVisible();
  // Newest first, each with its state, author, and a link to GitHub.
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(0)).toContainText("Pull request #7: Refactor cart");
  await expect(rows(page).nth(0)).toContainText("Open · grace · updated Sep 9, 2026");
  await expect(rows(page).nth(1)).toContainText("Merged");
  await expect(rows(page).nth(2)).toContainText("Issue #4: Guests cannot pay");
  await expect(page.getByRole("link", { name: "Issue #4: Guests cannot pay" })).toHaveAttribute("href", `https://github.com/acme/${name}/issues/4`);
  // Requirements are offered by title.
  const choose = page.getByLabel("Link to").first();
  await expect(choose.locator("option")).toHaveText(["Choose a requirement", "Guest checkout", "Saved carts"]);
  await page.screenshot({ path: testInfo.outputPath("unlinked-activity.png"), fullPage: true });
  await expectFitsPhone(page);

  // Linking it to a requirement takes it off the list.
  const form = page.getByRole("form", { name: "Link Issue #4" });
  await form.getByLabel("Link to").selectOption({ label: "Guest checkout" });
  // Linking works from the keyboard as well as by clicking.
  await activateWithKeyboard(form.getByRole("button", { name: "Link" }));
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByText("2 of the 3 most recently updated issues and pull requests are not linked")).toBeVisible();
  await expect(page.getByRole("link", { name: "Issue #4: Guests cannot pay" })).toHaveCount(0);

  // The requirement now has it as evidence.
  await page.goto(`/projects/${projectId}/requirements`);
  await page.getByRole("link", { name: "Guest checkout" }).first().click();
  await expect(page.locator('ul[aria-label="Linked evidence"] > li')).toContainText(["Guests cannot pay"]);
});

test("Observers read without linking, and a missing or unreadable repository says so", async ({ page, browser }) => {
  const projectId = await createProject(page, ["Guest checkout"]);
  await page.goto(`/projects/${projectId}/repository/unlinked`);
  await expect(page.getByText("No GitHub repository is connected to this project.")).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Connect a repository" })).toHaveAttribute("href", `/projects/${projectId}/settings/repository`);

  await connect(projectId, [item(4, "Guests cannot pay", "2026-09-03T10:00:00Z")]);
  const observer = await createTestSession("Angela Instructor");
  await addTestTeamMember(projectId, observer.userId, "observer");
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin });
  await context.addCookies([observer.cookie]);
  const angela = await context.newPage();
  await angela.goto(`/projects/${projectId}/repository/unlinked`);
  await expect(rows(angela)).toHaveCount(1);
  await expect(angela.getByText("Your role can read this list but not link items. Owners, Admins, and Members link them.")).toBeVisible();
  await expect(angela.getByLabel("Link to")).toHaveCount(0);
  await context.close();

  // With every recent item linked, the page says so.
  await page.goto(`/projects/${projectId}/repository/unlinked`);
  await page.getByLabel("Link to").selectOption({ label: "Guest checkout" });
  await page.getByRole("button", { name: "Link" }).click();
  await expect(page.getByText("The one issue or pull request GitHub lists is linked to a requirement.")).toBeVisible();
  await expect(rows(page)).toHaveCount(0);

  // The app uninstalled from the repository: the page explains and offers to try again.
  await runTestSql(`DELETE FROM public.project_repositories WHERE project_id = '${projectId}'`);
  await connect(projectId, [], false);
  await page.goto(`/projects/${projectId}/repository/unlinked`);
  await expect(page.getByText(/The SpecThread app is no longer installed on acme\/unlinked-\d+\. Connect the repository again\./)).toBeVisible();
  await expect(page.getByRole("link", { name: "Try again" })).toHaveAttribute("href", `/projects/${projectId}/repository/unlinked`);
});
