import type { Page } from "@playwright/test";
import { addTestTeamMember, createTestSession, createTestTeam, expect, expectFitsPhone, runTestSql, test } from "./fixtures";

// Milestones (US-51): how far each milestone's requirements are toward sign-off.
let owner: Awaited<ReturnType<typeof createTestSession>>;
test.use({ signedIn: false });
test.beforeEach(async ({ context }) => {
  owner = await createTestSession("Danielle Lead");
  await createTestTeam(owner.userId);
  await context.addCookies([owner.cookie]);
});

async function createProject(page: Page, requirements: { title: string; milestone: string | null }[]) {
  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill("Checkout");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  const projectId = page.url().split("/").at(-1)!;
  const urls: string[] = [];
  for (const { title, milestone } of requirements) {
    await page.goto(`/projects/${projectId}/requirements/new`);
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Criterion 1", { exact: true }).fill("Done");
    await page.getByRole("button", { name: "Create requirement" }).click();
    await expect(page).toHaveURL(/\/requirements\/[0-9a-f-]{36}$/);
    urls.push(page.url());
    if (milestone) await runTestSql(`UPDATE public.requirements SET milestone = '${milestone}' WHERE id = '${page.url().split("/").at(-1)}'`);
  }
  return { projectId, urls };
}

test("milestones count their requirements, say when one is Accepted, and open its filtered views", async ({ page, browser }, testInfo) => {
  const { projectId, urls } = await createProject(page, [
    { title: "Guest pays", milestone: "Sprint 1" }, { title: "Order ships", milestone: "Sprint 2" }, { title: "Refunds", milestone: null },
  ]);
  // A Reviewer accepts "Guest pays", since nobody accepts a requirement they wrote (no-self-accept rule).
  const reviewer = await createTestSession("Robert Client");
  await addTestTeamMember(projectId, reviewer.userId, "reviewer");
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin });
  await context.addCookies([reviewer.cookie]);
  const robert = await context.newPage();
  await robert.goto(urls[0]);
  await robert.getByRole("radio", { name: "Accept", exact: true }).check();
  await robert.getByRole("button", { name: "Record decision" }).click();
  await expect(robert.getByRole("button", { name: "Record decision" })).toBeEnabled();
  await context.close();

  await page.goto(`/projects/${projectId}`);
  await page.getByRole("link", { name: "Milestones", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/milestones$`));
  const cards = page.getByRole("list", { name: "Milestones" }).getByRole("listitem");
  await expect(cards).toHaveText([
    /^Sprint 1\s*Accepted\s*1 requirement · 0 Evidence complete · 1 Accepted · 0 waiting for a decision/,
    /^Sprint 2\s*In progress\s*1 requirement · 0 Evidence complete · 0 Accepted · 1 waiting for a decision/,
    /^No milestone\s*In progress\s*1 requirement/,
  ]);
  await expect(cards.nth(2).getByRole("link")).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("milestones.png"), fullPage: true });
  await expectFitsPhone(page);

  // Each milestone opens the requirement list, the matrix, and the export filtered to it.
  const sprint = cards.nth(1);
  await expect(sprint.getByRole("link", { name: "Traceability matrix" })).toHaveAttribute("href", `/projects/${projectId}/matrix?milestone=Sprint+2`);
  await expect(sprint.getByRole("link", { name: "Export PDF" })).toHaveAttribute("href", `/projects/${projectId}/exports?milestone=Sprint+2`);
  await sprint.getByRole("link", { name: "Requirements" }).click();
  await expect(page).toHaveURL(/requirements\?milestone=Sprint\+2$/);
  await expect(page.getByRole("list", { name: /requirements/i }).first().getByRole("listitem")).toHaveText([/Order ships/]);
});

test("a project without milestones explains how to set one, and an Observer reads the page", async ({ page, browser }) => {
  const { projectId } = await createProject(page, [{ title: "Guest pays", milestone: null }]);
  await page.goto(`/projects/${projectId}/milestones`);
  await expect(page.getByText("No requirement has a milestone yet. Set a milestone or sprint on a requirement's page to group it here.")).toBeVisible();

  const observer = await createTestSession("Angela Instructor");
  await addTestTeamMember(projectId, observer.userId, "observer");
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin });
  await context.addCookies([observer.cookie]);
  const angela = await context.newPage();
  expect((await angela.goto(`/projects/${projectId}/milestones`))?.status()).toBe(200);
  await expect(angela.getByRole("heading", { name: "Milestones", level: 1 })).toBeVisible();
  await context.close();
});
