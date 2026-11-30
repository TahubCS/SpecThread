import { createTestSession, expect, test } from "./fixtures";
import { clearApiFaults, failApi } from "../support/api-faults";

// US-39 (ADR-080). Each test signs in as its own new user, so comment emails start on.
let user: Awaited<ReturnType<typeof createTestSession>>;
test.use({ signedIn: false });
test.beforeEach(async ({ context }) => {
  user = await createTestSession("Notifications tester");
  await context.addCookies([user.cookie]);
});
test.afterEach(() => clearApiFaults(user.userId));

test("comment emails start on, can be turned off with the keyboard, and stay off on the next visit", async ({ page }, testInfo) => {
  await page.goto("/settings/notifications");
  await expect(page.getByRole("heading", { name: "Notification settings", level: 1 })).toBeVisible();
  const toggle = page.getByRole("switch", { name: "Email me about comments on requirements" });
  await expect(toggle).toBeChecked();
  await expect(page.getByText(/^Last saved/)).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Settings navigation" }).getByRole("link", { name: "Notifications", exact: true }))
    .toHaveAttribute("aria-current", "page");
  await page.screenshot({ path: testInfo.outputPath("notification-settings.png"), fullPage: true });

  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(toggle).not.toBeChecked();
  await page.getByRole("button", { name: "Save notification settings" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await expect(page.getByText(/^Last saved .+ UTC$/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("switch", { name: "Email me about comments on requirements" })).not.toBeChecked();

  await page.getByRole("switch", { name: "Email me about comments on requirements" }).check();
  await page.getByRole("button", { name: "Save notification settings" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("switch", { name: "Email me about comments on requirements" })).toBeChecked();
});

test("a failed save keeps the choice and says so; a failed read shows the error page instead of a guess", async ({ page }) => {
  await page.goto("/settings/notifications");
  await failApi(user.userId, { method: "PUT", path: "^/me/notification-settings$", status: 500 });
  await page.getByRole("switch", { name: "Email me about comments on requirements" }).uncheck();
  await page.getByRole("button", { name: "Save notification settings" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Your notification settings could not be saved. Please try again." })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Email me about comments on requirements" })).not.toBeChecked();
  await clearApiFaults(user.userId);
  await page.reload();
  await expect(page.getByRole("switch", { name: "Email me about comments on requirements" })).toBeChecked();

  await failApi(user.userId, { method: "GET", path: "^/me/notification-settings$", status: 500 });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Page unavailable" })).toBeVisible();
  await expect(page.getByRole("switch")).toHaveCount(0);
});

test("the old Inbox address opens Notification settings, and no Inbox link is left", async ({ page }) => {
  const response = await page.goto("/notifications");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/settings\/notifications$/);
  await expect(page.getByRole("heading", { name: "Notification settings", level: 1 })).toBeVisible();

  await page.goto("/dashboard");
  await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Reviews" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Inbox" })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByRole("button", { name: "Open navigation" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Inbox" })).toHaveCount(0);
  await page.goto("/settings/notifications");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
