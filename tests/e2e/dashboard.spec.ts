import type { Page } from "@playwright/test";
import { addTestTeamMember, createTestSession, createTestTeam, expect, test } from "./fixtures";
import { clearApiFaults, failApi } from "../support/api-faults";

// The dashboard (ADR-098): the user's real work, no sample data. An owner creates the work; a
// Reviewer opens the dashboard in their own browser context.
let owner: Awaited<ReturnType<typeof createTestSession>>;
let reviewer: Awaited<ReturnType<typeof createTestSession>>;
test.use({ signedIn: false });
test.beforeEach(async ({ context }) => {
  owner = await createTestSession("Danielle Lead");
  await createTestTeam(owner.userId, "Acme");
  reviewer = await createTestSession("Robert Client");
  await context.addCookies([owner.cookie]);
});
test.afterEach(async () => {
  await clearApiFaults(reviewer.userId);
});

async function createProject(page: Page, name: string, titles: string[]) {
  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill(name);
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

async function asReviewer(page: Page) {
  const context = await page.context().browser()!.newContext({ baseURL: new URL(page.url()).origin });
  await context.addCookies([reviewer.cookie]);
  return context.newPage();
}

test("the dashboard shows what waits for my decision and what others changed, each linking to its full page", async ({ page }, testInfo) => {
  const projectId = await createProject(page, "Checkout", ["Guest pays", "Order ships"]);
  await addTestTeamMember(projectId, reviewer.userId, "reviewer");
  const robert = await asReviewer(page);
  await robert.goto("/dashboard");

  await expect(robert.getByRole("heading", { name: "Your work", level: 1 })).toBeVisible();
  await expect(robert.getByText(/Preview|Sample requirements/)).toHaveCount(0);
  await expect(robert.getByText("2 requirements waiting · 2 not reviewed")).toBeVisible();
  await expect(robert.getByRole("list", { name: "Waiting for your decision" }).getByRole("listitem")).toHaveText([/Guest pays/, /Order ships/]);
  await expect(robert.getByRole("link", { name: "Open My reviews" })).toHaveAttribute("href", "/reviews");

  // The owner's changes are someone else's to the reviewer.
  const changes = robert.getByRole("list", { name: "Recent changes by others" });
  await expect(changes).toContainText("Guest pays");
  await expect(changes).toContainText("By Danielle Lead");
  await expect(robert.getByRole("link", { name: "Open Inbox" })).toHaveAttribute("href", "/notifications");
  await robert.screenshot({ path: testInfo.outputPath("dashboard.png"), fullPage: true });

  // An entry opens its requirement.
  await robert.getByRole("list", { name: "Waiting for your decision" }).getByRole("link", { name: /Order ships/ }).click();
  await expect(robert).toHaveURL(/\/requirements\/[0-9a-f-]{36}$/);

  // Keyboard: the New project button is reachable and fits a phone screen.
  await robert.goto("/dashboard");
  await robert.getByRole("main").getByRole("link", { name: "New project" }).focus();
  await expect(robert.getByRole("main").getByRole("link", { name: "New project" })).toBeFocused();
  await robert.setViewportSize({ width: 390, height: 844 });
  expect(await robert.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await robert.context().close();
});

test("an Observer is told they don't decide, and a failing API leaves the page usable", async ({ page }) => {
  const projectId = await createProject(page, "Billing", ["Invoices are emailed"]);
  await addTestTeamMember(projectId, reviewer.userId, "observer");
  const robert = await asReviewer(page);
  await robert.goto("/dashboard");
  await expect(robert.getByText("You don't record decisions in any active project. Owners, Admins, Members, and Reviewers do; Observers only read.")).toBeVisible();

  // Every section reads the user's projects; when that fails each says so and offers a retry.
  await failApi(reviewer.userId, { method: "GET", path: "^/projects$", status: 500, times: 20 });
  await robert.reload();
  await expect(robert.getByRole("heading", { name: "Your work", level: 1 })).toBeVisible();
  await expect(robert.getByText("Requirements waiting for your decision can't be shown right now.")).toBeVisible();
  await expect(robert.getByText("Recent changes can't be shown right now.")).toBeVisible();
  await expect(robert.getByRole("link", { name: "Try again" }).first()).toHaveAttribute("href", "/dashboard");
  await clearApiFaults(reviewer.userId);
  await robert.reload();
  await expect(robert.getByText("You don't record decisions in any active project.", { exact: false })).toBeVisible();
  await robert.context().close();
});
