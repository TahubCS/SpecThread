import { activateWithKeyboard, addTestTeamMember, createTestSession, createTestTeam, expect, test } from "./fixtures";
import { clearApiFaults, failApi } from "../support/api-faults";

// The inbox (US-50): other people's changes across the user's projects, from the audit trail.
let owner: Awaited<ReturnType<typeof createTestSession>>;
test.use({ signedIn: false });
test.beforeEach(async ({ context }) => {
  owner = await createTestSession("Danielle Lead");
  await createTestTeam(owner.userId);
  await context.addCookies([owner.cookie]);
});
test.afterEach(async () => {
  await clearApiFaults(owner.userId);
});

test("the inbox shows what others changed, leaves out my own changes, filters by kind, and names an unreadable project", async ({ page, browser }, testInfo) => {
  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill("Checkout");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  const projectId = page.url().split("/").at(-1)!;
  await page.goto(`/projects/${projectId}/requirements/new`);
  await page.getByLabel("Title").fill("Guest pays");
  await page.getByLabel("Criterion 1", { exact: true }).fill("Done");
  await page.getByRole("button", { name: "Create requirement" }).click();
  await expect(page).toHaveURL(/\/requirements\/[0-9a-f-]{36}$/);
  const requirementUrl = page.url();

  // Only the owner has acted so far: nothing from anyone else.
  await page.goto("/notifications");
  await expect(page.getByRole("heading", { name: "Inbox", level: 1 })).toBeVisible();
  await expect(page.getByText("Nobody else has changed anything in your projects yet.")).toBeVisible();

  // A Reviewer comments and decides in their own browser.
  const reviewer = await createTestSession("Robert Client");
  await addTestTeamMember(projectId, reviewer.userId, "reviewer");
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin });
  await context.addCookies([reviewer.cookie]);
  const robert = await context.newPage();
  await robert.goto(requirementUrl);
  await robert.getByLabel("Add a comment").fill("Please link the release.");
  await robert.getByRole("button", { name: "Post comment" }).click();
  await expect(robert.getByText("Please link the release.")).toBeVisible();
  await robert.getByRole("radio", { name: "Request more evidence", exact: true }).check();
  await robert.getByLabel(/^Note/).fill("Link the release.");
  await robert.getByRole("button", { name: "Record decision" }).click();
  await expect(robert.getByRole("button", { name: "Record decision" })).toBeEnabled();
  await context.close();

  // The owner's sidebar Inbox shows Robert's changes, newest first, and none of their own.
  await page.goto("/projects");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Inbox" }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  const inbox = page.getByRole("list", { name: "Inbox" }).getByRole("listitem");
  await expect(inbox).toHaveText([
    /^Decision\s*Guest pays: Recorded “More evidence requested” on version 1\s*Checkout · By Robert Client · /,
    /^Comment\s*Guest pays: Posted a comment\s*Checkout · By Robert Client · /,
  ]);
  await expect(page.getByRole("main")).not.toContainText("Please link the release.");
  await expect(page.getByRole("main")).not.toContainText("Danielle Lead");
  await page.screenshot({ path: testInfo.outputPath("inbox.png"), fullPage: true });

  // One kind of change at a time; each entry opens its requirement.
  // From the keyboard, as a mouse-free user would.
  await activateWithKeyboard(page.getByRole("navigation", { name: "Kinds of change" }).getByRole("link", { name: "Comment" }));
  await expect(page).toHaveURL(/area=comment$/);
  await expect(inbox).toHaveText([/^Comment\s*Guest pays: Posted a comment/]);
  await page.getByRole("navigation", { name: "Kinds of change" }).getByRole("link", { name: "Follow-up" }).click();
  await expect(page.getByText("No follow-up changes by other people yet.")).toBeVisible();
  await page.goto("/notifications");
  await inbox.first().getByRole("link", { name: "Guest pays" }).click();
  await expect(page).toHaveURL(requirementUrl);

  // A project whose audit trail can't be read is named.
  await failApi(owner.userId, { method: "GET", path: `^/projects/${projectId}/audit$`, status: 500 });
  await page.goto("/notifications");
  await expect(page.getByText("Changes in Checkout can't be shown right now. Try again in a few minutes.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Inbox" })).toHaveCount(0);

  // The header's bell opens the same page at phone width, which fits without sideways scrolling.
  await clearApiFaults(owner.userId);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/projects");
  await page.getByRole("link", { name: "Inbox" }).first().click();
  await expect(page).toHaveURL(/\/notifications$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
