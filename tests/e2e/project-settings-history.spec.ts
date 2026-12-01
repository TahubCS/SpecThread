import { addTestTeamMember, createTestSession, createTestTeam, expect, test } from "./fixtures";
import { clearApiFaults, failApi } from "../support/api-faults";

let owner: Awaited<ReturnType<typeof createTestSession>>;
test.use({ signedIn: false });
test.beforeEach(async ({ context }) => {
  owner = await createTestSession("Danielle Lead");
  await createTestTeam(owner.userId);
  await context.addCookies([owner.cookie]);
});
test.afterEach(() => clearApiFaults(owner.userId));

test("settings history is readable on a phone and opens from project settings, the audit trail, and Inbox", async ({ page, browser }, testInfo) => {
  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill("Checkout");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  const projectId = page.url().split("/").at(-1)!;
  const settingsPath = `/projects/${projectId}/settings`;
  const historyPath = `${settingsPath}/audit`;

  await failApi(owner.userId, { method: "PATCH", path: `^/projects/${projectId}$`, status: 500 });
  await page.goto(settingsPath);
  await page.getByLabel("Project name").fill("Failed rename");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "The name could not be saved. Please try again." })).toBeVisible();
  await clearApiFaults(owner.userId);
  await page.getByLabel("Project name").fill("Payments");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  const observer = await createTestSession("History reader");
  await addTestTeamMember(projectId, observer.userId, "observer");
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: { width: 390, height: 844 } });
  try {
    await context.addCookies([observer.cookie]);
    const reader = await context.newPage();
    await reader.goto(settingsPath);
    const historyLink = reader.getByRole("link", { name: /Settings history/ });
    await historyLink.focus();
    await expect(historyLink).toBeFocused();
    await reader.keyboard.press("Enter");
    await expect(reader).toHaveURL(new RegExp(`${historyPath}$`));
    await expect(reader.getByRole("navigation", { name: "Project sections" }).getByRole("link", { name: "Settings" }))
      .toHaveAttribute("aria-current", "page");
    const historyRows = reader.getByRole("list", { name: "Settings history" }).getByRole("listitem");
    await expect(historyRows).toHaveText([
      /^Renamed the project from “Checkout” to “Payments”\s*By Danielle Lead · /,
      /^Created the project\s*By Danielle Lead · /,
    ]);
    await expect(historyRows.locator("time").first()).toHaveAttribute("datetime", /Z$/);
    await expect(reader.getByRole("region", { name: "Newest first" }).getByRole("button")).toHaveCount(0);
    expect(await reader.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await reader.screenshot({ path: testInfo.outputPath("settings-history-mobile.png"), fullPage: true });

    await reader.goto(`/projects/${projectId}/audit`);
    const audit = reader.getByRole("list", { name: "Audit trail" });
    await expect(audit.getByRole("listitem").first()).toContainText("Renamed the project");
    await audit.getByRole("link", { name: "Settings history" }).first().click();
    await expect(reader).toHaveURL(new RegExp(`${historyPath}$`));

    await reader.goto("/notifications?area=comment");
    await expect(reader.getByText("No comment changes by other people yet.")).toBeVisible();
    const filter = reader.getByRole("link", { name: "Project settings", exact: true });
    await filter.click();
    await expect(reader).toHaveURL(/area=project_settings$/);
    await expect(filter).toHaveAttribute("aria-current", "page");
    const inbox = reader.getByRole("list", { name: "Inbox" });
    await expect(inbox.getByRole("listitem")).toHaveCount(2);
    await expect(inbox.getByRole("listitem").first()).toContainText("Renamed the project");
    await inbox.getByRole("link", { name: "Settings history" }).first().click();
    await expect(reader).toHaveURL(new RegExp(`${historyPath}$`));
  } finally {
    await context.close();
  }

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(historyPath);
  await expect(page.getByText("Renamed the project from “Checkout” to “Payments”")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("settings-history-desktop.png"), fullPage: true });

  const endpoint = `^/projects/${projectId}/settings/history$`;
  await failApi(owner.userId, { method: "GET", path: endpoint, status: 404 });
  await page.goto(historyPath);
  await expect(page.getByText("Settings history can't be shown right now.", { exact: false })).toBeVisible();
  await clearApiFaults(owner.userId);
  await failApi(owner.userId, { method: "GET", path: endpoint, status: 500 });
  await page.goto(historyPath);
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeVisible();
  await clearApiFaults(owner.userId);
  await retry.click();
  await expect(page.getByRole("list", { name: "Settings history" }).getByRole("listitem")).toHaveCount(2);
});
