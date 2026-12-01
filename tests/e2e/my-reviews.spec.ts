import type { Page } from "@playwright/test";
import { activateWithKeyboard, addTestTeamMember, createTestSession, createTestTeam, expect, test } from "./fixtures";
import { clearApiFaults, failApi } from "../support/api-faults";

// My reviews (US-48): the requirements waiting for the signed-in user's decision across projects.
// The owner creates the work; a Reviewer and an Observer read it in their own browser contexts.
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

test("a reviewer sees what waits for their decision across projects, and a decided requirement leaves the list", async ({ page, browser }, testInfo) => {
  const checkout = await createProject(page, "Checkout", ["Guest pays", "Order ships"]);
  const billing = await createProject(page, "Billing", ["Invoices are emailed"]);
  await addTestTeamMember(checkout.projectId, reviewer.userId, "reviewer");
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin });
  await context.addCookies([reviewer.cookie]);
  const robert = await context.newPage();

  // The sidebar's Reviews link opens the list.
  await robert.goto("/projects");
  await robert.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Reviews" }).click();
  await expect(robert).toHaveURL(/\/reviews$/);
  await expect(robert.getByRole("heading", { name: "My reviews", level: 1 })).toBeVisible();
  await expect(robert.getByText("3 requirements waiting in 2 projects · 3 not reviewed")).toBeVisible();
  const waiting = (name: string) => robert.getByRole("list", { name: `Waiting in ${name}` }).getByRole("listitem");
  await expect(waiting("Checkout")).toHaveText([/Guest pays.*Not reviewed/, /Order ships.*Not reviewed/]);
  await expect(waiting("Billing")).toHaveText([/Invoices are emailed.*Not reviewed/]);
  await expect(robert.getByText("Acme").first()).toBeVisible();
  await robert.screenshot({ path: testInfo.outputPath("my-reviews.png"), fullPage: true });

  // Each entry opens the requirement, where the decision is recorded; once decided it leaves the list.
  // From the keyboard, as a mouse-free user would.
  await activateWithKeyboard(waiting("Checkout").filter({ hasText: "Order ships" }).getByRole("link"));
  await expect(robert).toHaveURL(checkout.urls[1]);
  await robert.getByRole("radio", { name: "Accept", exact: true }).check();
  await robert.getByRole("button", { name: "Record decision" }).click();
  await expect(robert.getByRole("button", { name: "Record decision" })).toBeEnabled();
  await robert.goto("/reviews");
  await expect(waiting("Checkout")).toHaveText([/Guest pays/]);
  await expect(robert.getByText("2 requirements waiting in 2 projects · 2 not reviewed")).toBeVisible();

  // A project whose requirements can't be read is named; the rest still show.
  await failApi(reviewer.userId, { method: "GET", path: `^/projects/${billing.projectId}/requirements$`, status: 500 });
  await robert.reload();
  await expect(robert.getByText("Billing can't be shown right now. Try again in a few minutes.")).toBeVisible();
  await expect(waiting("Checkout")).toHaveText([/Guest pays/]);
  await clearApiFaults(reviewer.userId);

  // At phone width the list fits without sideways scrolling.
  await robert.setViewportSize({ width: 390, height: 844 });
  await robert.reload();
  expect(await robert.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await context.close();
});

test("an Observer is told they don't record decisions, and nothing waiting says so plainly", async ({ page, browser }) => {
  const { projectId, urls } = await createProject(page, "Checkout", ["Guest pays"]);
  const observer = await createTestSession("Angela Instructor");
  await addTestTeamMember(projectId, observer.userId, "observer");
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin });
  await context.addCookies([observer.cookie]);
  const angela = await context.newPage();
  await angela.goto("/reviews");
  await expect(angela.getByText("You don't record decisions in any active project. Owners, Admins, Members, and Reviewers do; Observers only read.")).toBeVisible();
  await expect(angela.getByRole("list", { name: /^Waiting in/ })).toHaveCount(0);
  await context.close();

  // The owner decides on the only requirement (asking for more, as its author can't accept it, ADR-085), and then has nothing waiting.
  await page.goto(urls[0]);
  await page.getByRole("radio", { name: "Request more evidence", exact: true }).check();
  await page.getByLabel(/^Note/).fill("Link the release.");
  await page.getByRole("button", { name: "Record decision" }).click();
  await expect(page.getByRole("button", { name: "Record decision" })).toBeEnabled();
  await page.goto("/reviews");
  await expect(page.getByText("Nothing is waiting for your decision. Every requirement's latest decision is current.")).toBeVisible();

  // With another project unreadable, nothing is claimed about it.
  const other = await createProject(page, "Billing", []);
  await failApi(owner.userId, { method: "GET", path: `^/projects/${other.projectId}/requirements$`, status: 500 });
  await page.goto("/reviews");
  await expect(page.getByText("Billing can't be shown right now. Try again in a few minutes.")).toBeVisible();
  await expect(page.getByText(/Nothing is waiting for your decision/)).toHaveCount(0);
  await clearApiFaults(owner.userId);
});
