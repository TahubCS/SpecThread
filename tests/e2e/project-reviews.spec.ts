import type { Page } from "@playwright/test";
import { activateWithKeyboard, addTestTeamMember, createTestSession, createTestTeam, expect, test } from "./fixtures";

// A project's Reviews page (US-55): what waits for a decision and where decisions stand. The owner
// creates the work; a Reviewer and an Observer act in their own browser contexts.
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

async function record(page: Page, url: string, choice: "Accept" | "Reject" | "Request more evidence", note?: string) {
  await page.goto(url);
  await page.getByRole("radio", { name: choice, exact: true }).check();
  if (note) await page.getByLabel(/^Note/).fill(note);
  await page.getByRole("button", { name: "Record decision" }).click();
  await expect(page.getByRole("button", { name: "Record decision" })).toBeEnabled();
  await expect(page.locator(".review-current")).toBeVisible();
}

const count = (page: Page, text: string) => page.getByRole("list", { name: "Requirements by review decision" }).getByRole("listitem").filter({ hasText: text });
const waiting = (page: Page) => page.getByRole("list", { name: "Requirements waiting for a decision" }).getByRole("listitem");

test("the project's Reviews page counts decisions and lists what waits, and a decision moves it", async ({ page, browser }, testInfo) => {
  const { projectId, urls } = await createProject(page, ["Guest pays", "Order ships", "Invoices are emailed"]);
  const reviewer = await createTestSession("Robert Client");
  await addTestTeamMember(projectId, reviewer.userId, "reviewer");
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin });
  await context.addCookies([reviewer.cookie]);
  const robert = await context.newPage();
  await record(robert, urls[0], "Accept");
  await record(page, urls[1], "Request more evidence", "Link the pull request.");

  await page.goto(`/projects/${projectId}`);
  await page.getByRole("main").getByRole("link", { name: "Reviews", exact: true }).click();
  await expect(page).toHaveURL(`/projects/${projectId}/reviews`);
  await expect(page.getByRole("heading", { name: "Reviews", level: 1 })).toBeVisible();
  await expect(count(page, "Waiting for a decision")).toContainText("1");
  await expect(count(page, "Accepted")).toContainText("1");
  await expect(count(page, "More evidence requested")).toContainText("1");
  await expect(count(page, "Rejected")).toContainText("0");
  await expect(page.getByText("1 not reviewed")).toBeVisible();
  await expect(waiting(page)).toHaveText([/Invoices are emailed\s*Not reviewed yet · Evidence incomplete/]);
  await page.screenshot({ path: testInfo.outputPath("project-reviews.png"), fullPage: true });

  // Each entry opens its requirement; once a decision is recorded nothing waits.
  // From the keyboard, as a mouse-free user would.
  await activateWithKeyboard(waiting(page).getByRole("link", { name: "Invoices are emailed" }));
  await expect(page).toHaveURL(urls[2]);
  await record(robert, urls[2], "Reject", "Not what the client asked for.");
  await page.goto(`/projects/${projectId}/reviews`);
  await expect(page.getByText("Nothing is waiting. Every active requirement's latest decision is current.")).toBeVisible();
  await expect(count(page, "Rejected")).toContainText("1");
  await expect(count(page, "Waiting for a decision")).toContainText("0");

  // At phone width the page fits without sideways scrolling.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await context.close();
});

test("Observers read the page and are told they don't decide, and an empty project says so", async ({ page, browser }) => {
  const empty = await createProject(page, []);
  await page.goto(`/projects/${empty.projectId}/reviews`);
  await expect(page.getByText("This project has no requirements yet.")).toBeVisible();

  const { projectId } = await createProject(page, ["Guest pays"]);
  const observer = await createTestSession("Angela Instructor");
  await addTestTeamMember(projectId, observer.userId, "observer");
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin });
  await context.addCookies([observer.cookie]);
  const angela = await context.newPage();
  const response = await angela.goto(`/projects/${projectId}/reviews`);
  expect(response?.status()).toBe(200);
  await expect(angela.getByText("Your role can read reviews but not record decisions. Owners, Admins, Members, and Reviewers do.")).toBeVisible();
  await expect(waiting(angela)).toHaveText([/Guest pays/]);
  await context.close();
});
