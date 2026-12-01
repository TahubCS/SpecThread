import type { Page } from "@playwright/test";
import { activateWithKeyboard, addTestTeamMember, createTestSession, createTestTeam, expect, runTestSql, test } from "./fixtures";

// The traceability matrix (US-49): a row per active requirement, a column per part of the
// Evidence complete rule and the latest decision.
let owner: Awaited<ReturnType<typeof createTestSession>>;
test.use({ signedIn: false });
test.beforeEach(async ({ context }) => {
  owner = await createTestSession("Danielle Lead");
  await createTestTeam(owner.userId);
  await context.addCookies([owner.cookie]);
});

async function createProject(page: Page, requirements: { title: string; milestone?: string }[]) {
  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill("Checkout");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  const projectId = page.url().split("/").at(-1)!;
  const ids: string[] = [];
  for (const { title } of requirements) {
    await page.goto(`/projects/${projectId}/requirements/new`);
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Criterion 1", { exact: true }).fill("Done");
    await page.getByRole("button", { name: "Create requirement" }).click();
    await expect(page).toHaveURL(/\/requirements\/[0-9a-f-]{36}$/);
    ids.push(page.url().split("/").at(-1)!);
  }
  for (const [index, { milestone }] of requirements.entries()) {
    if (milestone) await runTestSql(`UPDATE public.requirements SET milestone = '${milestone}' WHERE id = '${ids[index]}'`);
  }
  return { projectId, ids };
}

test("the overview opens a matrix of every requirement against each part of its evidence and its decision", async ({ page, browser }, testInfo) => {
  const { projectId, ids } = await createProject(page, [{ title: "Guest pays", milestone: "Sprint 1" }, { title: "Order ships", milestone: "Sprint 2" }]);
  // A Reviewer accepts one requirement; its author can't (ADR-085).
  const reviewer = await createTestSession("Robert Client");
  await addTestTeamMember(projectId, reviewer.userId, "reviewer");
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin });
  await context.addCookies([reviewer.cookie]);
  const robert = await context.newPage();
  await robert.goto(`/projects/${projectId}/requirements/${ids[1]}`);
  await robert.getByRole("radio", { name: "Accept", exact: true }).check();
  await robert.getByRole("button", { name: "Record decision" }).click();
  await expect(robert.getByRole("button", { name: "Record decision" })).toBeEnabled();
  await context.close();

  await page.goto(`/projects/${projectId}`);
  await page.getByRole("link", { name: "Traceability matrix" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/matrix$`));
  const table = page.getByRole("table");
  await expect(table.getByRole("columnheader")).toHaveText([
    "Requirement", "Milestone", "Criteria", "Issue", "Merged pull request", "Checks passed", "Release", "Evidence complete", "Decision",
  ]);
  const rows = table.getByRole("row");
  await expect(rows.nth(1)).toHaveText(/Guest pays\s*Sprint 1\s*Version 1\s*Missing\s*Missing\s*Missing\s*Missing\s*Missing\s*Not reviewed/);
  await expect(rows.nth(2)).toHaveText(/Order ships\s*Sprint 2\s*Version 1.*Missing\s*Accepted/);
  await expect(page.getByText("2 requirements")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("matrix.png"), fullPage: true });

  // One milestone only; each requirement opens its page.
  await page.getByLabel("Milestone or sprint").selectOption("Sprint 2");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/milestone=Sprint\+2/);
  await expect(table.getByRole("rowheader")).toHaveText(["Order ships"]);
  // From the keyboard, as a mouse-free user would.
  await activateWithKeyboard(table.getByRole("link", { name: "Order ships" }));
  await expect(page).toHaveURL(new RegExp(`/requirements/${ids[1]}$`));

  // At phone width the table scrolls in its own frame; the page doesn't.
  await page.goto(`/projects/${projectId}/matrix`);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("region", { name: "2 requirements" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("matrix-phone.png"), fullPage: true });
});

test("Observers read the matrix, and an empty project or milestone says so", async ({ page, browser }) => {
  const { projectId } = await createProject(page, []);
  await page.goto(`/projects/${projectId}/matrix`);
  await expect(page.getByText("This project has no requirements yet.")).toBeVisible();
  await page.goto(`/projects/${projectId}/matrix?milestone=Sprint%209`);
  await expect(page.getByText("No requirements in Sprint 9.")).toBeVisible();

  const observer = await createTestSession("Angela Instructor");
  await addTestTeamMember(projectId, observer.userId, "observer");
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin });
  await context.addCookies([observer.cookie]);
  const angela = await context.newPage();
  const response = await angela.goto(`/projects/${projectId}/matrix`);
  expect(response?.status()).toBe(200);
  await expect(angela.getByRole("heading", { name: "Traceability matrix", level: 1 })).toBeVisible();
  await context.close();
});
