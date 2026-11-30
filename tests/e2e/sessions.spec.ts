import type { Browser } from "@playwright/test";
import { addTestSession, createTestSession, expect, runTestSql, test, type TestCookie } from "./fixtures";

// US-41 (ADR-072). Each test signs in as its own new user, so the session list is its own.
const FIREFOX_WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0";
const SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

let user: Awaited<ReturnType<typeof createTestSession>>;
test.use({ signedIn: false });
test.beforeEach(async ({ context }) => {
  user = await createTestSession("Session tester");
  await context.addCookies([user.cookie]);
});

/** Opens a page in a fresh browser as the given session and returns where it ended up. */
async function landingFor(browser: Browser, cookie: TestCookie, path = "/dashboard") {
  const context = await browser.newContext();
  await context.addCookies([cookie]);
  const page = await context.newPage();
  await page.goto(path);
  const url = new URL(page.url()).pathname;
  await context.close();
  return url;
}

test("this device is listed first, and another session is signed out only after confirming", async ({ page, browser }, testInfo) => {
  const laptop = await addTestSession(user.userId, { userAgent: FIREFOX_WINDOWS, ipAddress: "203.0.113.7", ageDays: 2 });
  const phone = await addTestSession(user.userId, { userAgent: SAFARI_IPHONE, ipAddress: "198.51.100.23" });

  await page.goto("/settings/sessions");
  await expect(page.getByRole("heading", { name: "Sessions", level: 1 })).toBeVisible();
  const rows = page.getByRole("list", { name: "Your sessions" }).getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("(this device)");
  await expect(rows.first().getByRole("button")).toHaveCount(0);
  await expect(rows.nth(1)).toContainText("Safari on iOS");
  await expect(rows.nth(2)).toContainText("Firefox on Windows");
  await expect(rows.nth(2)).toContainText(/Signed in .+ UTC · Last active /);
  // Better Auth stores IP addresses, but the page never shows them.
  await expect(page.getByText("203.0.113.7")).toHaveCount(0);
  await expect(page.getByText("198.51.100.23")).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("sessions.png"), fullPage: true });

  await rows.nth(2).getByRole("button", { name: /^Sign out Firefox on Windows/ }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(rows).toHaveCount(3);

  await rows.nth(2).getByRole("button", { name: /^Sign out Firefox on Windows/ }).click();
  await page.getByRole("button", { name: "Yes, sign it out" }).click();
  await expect(rows).toHaveCount(2);
  await expect(page.getByRole("list", { name: "Your sessions" })).not.toContainText("Firefox on Windows");

  expect(await landingFor(browser, laptop.cookie)).toBe("/login");
  expect(await landingFor(browser, phone.cookie)).toBe("/dashboard");
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("every other session is signed out at once after confirming, and this device stays signed in", async ({ page, browser }) => {
  const laptop = await addTestSession(user.userId, { userAgent: FIREFOX_WINDOWS });
  const phone = await addTestSession(user.userId, { userAgent: SAFARI_IPHONE });
  const stranger = await createTestSession("Someone else");

  await page.goto("/settings/sessions");
  await page.getByRole("button", { name: "Sign out all other sessions" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("list", { name: "Your sessions" }).getByRole("listitem")).toHaveCount(3);

  await page.getByRole("button", { name: "Sign out all other sessions" }).click();
  await page.getByRole("button", { name: "Yes, sign out all other sessions" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Every other session was signed out." })).toBeVisible();
  await expect(page.getByRole("list", { name: "Your sessions" }).getByRole("listitem")).toHaveCount(1);
  await expect(page.getByText("You are not signed in anywhere else.")).toBeVisible();

  expect(await landingFor(browser, laptop.cookie)).toBe("/login");
  expect(await landingFor(browser, phone.cookie)).toBe("/login");
  // Only this user's sessions end.
  expect(await landingFor(browser, stranger.cookie)).toBe("/dashboard");
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("a sign-in older than a day is asked to sign in again, and can still sign out other sessions", async ({ page, browser }) => {
  const laptop = await addTestSession(user.userId, { userAgent: FIREFOX_WINDOWS });
  await runTestSql(`UPDATE public.session SET "createdAt" = now() - interval '2 days' WHERE "userId" = '${user.userId}' AND id <> '${laptop.id}'`);

  await page.goto("/settings/sessions");
  await expect(page.getByRole("heading", { name: "Sign in again to see your sessions" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Your sessions" })).toHaveCount(0);

  await page.getByRole("button", { name: "Sign out all other sessions" }).click();
  await page.getByRole("button", { name: "Yes, sign out all other sessions" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Every other session was signed out." })).toBeVisible();
  expect(await landingFor(browser, laptop.cookie)).toBe("/login");

  await page.getByRole("button", { name: "Sign in again" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fsettings%2Fsessions$/);
  expect(await landingFor(browser, user.cookie)).toBe("/login");
});

test("sessions fit a narrow screen and are signed out with the keyboard", async ({ page }, testInfo) => {
  await addTestSession(user.userId, { userAgent: SAFARI_IPHONE });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings/sessions");
  const rows = page.getByRole("list", { name: "Your sessions" }).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("sessions-mobile.png"), fullPage: true });

  await rows.nth(1).getByRole("button", { name: /^Sign out Safari on iOS/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Yes, sign it out" }).focus();
  await page.keyboard.press("Enter");
  await expect(rows).toHaveCount(1);
});

test("signed-out visitors are sent to sign in and come back to Sessions", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/settings/sessions");
  await expect(page).toHaveURL(/\/login\?next=%2Fsettings%2Fsessions$/);
  await context.close();
});
