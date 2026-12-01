import type { Page } from "@playwright/test";
import { activateWithKeyboard, addTestTeamMember, createTestSession, createTestTeam, expect, test } from "./fixtures";

// A project's Insights page (US-58, ADR-090): progress, review times, and new requirements per week.
let owner: Awaited<ReturnType<typeof createTestSession>>;
test.use({ signedIn: false });
test.beforeEach(async ({ context }) => {
  owner = await createTestSession("Danielle Lead");
  await createTestTeam(owner.userId, "Acme");
  await context.addCookies([owner.cookie]);
});

async function createProject(page: Page, titles: string[]) {
  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill("Checkout");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  const projectId = page.url().split("/").at(-1)!;
  const urls: string[] = [];
  for (const title of titles) {
    await page.goto(`/projects/${projectId}/requirements/new`);
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Criterion 1", { exact: true }).fill("Done");
    await page.getByRole("button", { name: "Create requirement" }).click();
    await expect(page).toHaveURL(/\/requirements\/[0-9a-f-]{36}$/);
    urls.push(page.url());
  }
  return { projectId, urls };
}

const tile = (page: Page, text: string) => page.getByRole("list", { name: "Progress toward sign-off" }).getByRole("listitem").filter({ hasText: text });

test("an Observer reads how far the project is, how long decisions take, and what was added this week", async ({ page, browser }, testInfo) => {
  const { projectId, urls } = await createProject(page, ["Guest pays", "Order ships"]);
  const reviewer = await createTestSession("Robert Client");
  await addTestTeamMember(projectId, reviewer.userId, "reviewer");
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin });
  await context.addCookies([reviewer.cookie]);
  const robert = await context.newPage();
  await robert.goto(urls[0]);
  await robert.getByRole("radio", { name: "Accept", exact: true }).check();
  await robert.getByRole("button", { name: "Record decision" }).click();
  await expect(robert.locator(".review-current")).toBeVisible();
  await context.close();

  const observer = await createTestSession("Angela Instructor");
  await addTestTeamMember(projectId, observer.userId, "observer");
  const observing = await browser.newContext({ baseURL: new URL(page.url()).origin });
  await observing.addCookies([observer.cookie]);
  const angela = await observing.newPage();
  await angela.goto(`/projects/${projectId}`);
  // From the keyboard, as a mouse-free user would.
  await activateWithKeyboard(angela.getByRole("link", { name: "Insights" }));
  await expect(angela).toHaveURL(`/projects/${projectId}/insights`);
  await expect(angela.getByRole("heading", { name: "Insights", level: 1 })).toBeVisible();
  await expect(tile(angela, "Active requirements")).toContainText("2");
  await expect(tile(angela, "Evidence complete")).toContainText("0%");
  await expect(tile(angela, "Accepted")).toContainText("50% Accepted (1)");
  await expect(angela.getByText("Current decisions came a median of less than a day after the requirement was created (1 requirement).")).toBeVisible();
  await expect(angela.getByText("1 waiting for a decision, a median of less than a day since their last change.")).toBeVisible();
  await expect(angela.getByRole("link", { name: "Order ships" })).toHaveAttribute("href", urls[1].replace(new URL(urls[1]).origin, ""));
  // Both were created this week, the last row.
  const rows = angela.getByRole("table").getByRole("row");
  await expect(rows).toHaveCount(9);
  await expect(rows.last().getByRole("cell")).toHaveText("2");
  await angela.screenshot({ path: testInfo.outputPath("insights.png"), fullPage: true });
  await angela.setViewportSize({ width: 390, height: 844 });
  expect(await angela.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await observing.close();
});

test("a project with no requirements says so", async ({ page }) => {
  const { projectId } = await createProject(page, []);
  await page.goto(`/projects/${projectId}/insights`);
  await expect(page.getByText("This project has no requirements yet.")).toBeVisible();
});
