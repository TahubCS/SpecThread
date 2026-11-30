import { ONBOARDED_COOKIE, onboardedCookieValue } from "../../app/web/src/lib/onboarding-cookie";
import { createTestSession, expect, test } from "./fixtures";
import { clearApiFaults, failApi } from "../support/api-faults";

const secret = () => process.env.SPECTHREAD_TEST_AUTH_SECRET!;

test("unfinished first-team setup resumes across pages and browser sessions", async ({ browser }, testInfo) => {
  const session = await createTestSession("New user", false);
  let context = await browser.newContext({ baseURL: "http://127.0.0.1:3100", viewport: { width: 390, height: 844 } });
  try {
    await context.addCookies([session.cookie]);
    let page = await context.newPage();
    for (const path of ["/dashboard", "/projects/new", "/teams/new", "/settings", "/not-a-route"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/onboarding$/);
      await expect(page.getByRole("heading", { name: "Name your first team" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Main navigation" })).toHaveCount(0);
    }
    await context.close();
    context = await browser.newContext({ baseURL: "http://127.0.0.1:3100", viewport: { width: 390, height: 844 } });
    await context.addCookies([session.cookie]);
    page = await context.newPage();
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/onboarding$/);
    await page.getByLabel("Team name").fill("Spec Thread");
    await page.getByLabel("Description").fill("Our first team");
    await page.screenshot({ path: testInfo.outputPath("onboarding-mobile.png"), fullPage: true });
    await page.getByLabel("Team name").fill("   ");
    await page.getByLabel("Description").fill("Our first team");
    await page.getByRole("button", { name: "Create team", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Check the team details");
    await expect(page.getByLabel("Description")).toHaveValue("Our first team");
    await page.getByLabel("Team name").fill("Spec Thread");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("button", { name: "Create team", exact: true }).click();
    await expect(page).toHaveURL(/\/teams\/[\da-f-]{36}$/);
    await expect(page.getByRole("heading", { name: "Spec Thread", level: 1 })).toBeVisible();
    await page.goto("/onboarding");
    await expect(page).toHaveURL(/\/teams$/);
    await page.goto("/projects/new");
    await expect(page).toHaveURL(/\/projects\/new$/);
  } finally { await context.close(); session.remove(); }
});

test("team groups expand independently and persist favorites and expansion", async ({ page, context }, testInfo) => {
  const session = await createTestSession("Navigation owner");
  try {
    await context.clearCookies(); await context.addCookies([session.cookie]);
    for (const name of ["A team", "Z team"]) {
      await page.goto("/teams/new");
      await page.getByLabel("Team name").fill(name);
      await page.getByRole("button", { name: "Create team", exact: true }).click();
      await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    }
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    const first = nav.getByRole("region", { name: "A team", exact: true });
    const second = nav.getByRole("region", { name: "Z team", exact: true });
    await expect(first.getByRole("link", { name: "Home", exact: true })).toBeVisible();
    await expect(second.getByRole("link", { name: "Home", exact: true })).toBeVisible();
    await second.getByRole("button", { name: "Team actions for Z team", exact: true }).click();
    const menu = second.getByRole("group", { name: "Actions for Z team", exact: true });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("link")).toHaveText(["Team settings", "Open archive"]);
    await expect(menu.getByRole("button", { name: "Leave team…", exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("team-menu-desktop.png"), fullPage: true });
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await second.getByRole("button", { name: "Team actions for Z team", exact: true }).press("Enter");
    await expect(menu).toBeVisible();
    await menu.getByRole("button", { name: "Favorite", exact: true }).click();
    await expect(nav.getByRole("region").first()).toHaveAccessibleName("Z team");
    await first.getByRole("button", { name: "Collapse A team", exact: true }).click();
    await expect(first.getByRole("link", { name: "Home", exact: true })).toHaveCount(0);
    await expect(second.getByRole("link", { name: "Home", exact: true })).toBeVisible();
    await page.reload();
    await expect(first.getByRole("button", { name: "Expand A team", exact: true })).toHaveAttribute("aria-expanded", "false");
    await expect(nav.getByRole("region").first()).toHaveAccessibleName("Z team");
    await first.getByRole("button", { name: "Expand A team", exact: true }).click();
    await expect(first.getByRole("link", { name: "Home", exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("teams-navigation-desktop.png"), fullPage: true });
  } finally { session.remove(); }
});

test("finished setup is remembered in a cookie bound to the user", async ({ browser }) => {
  const done = await createTestSession("Onboarded user");
  const pending = await createTestSession("Pending user", false);
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:3100" });
  try {
    await context.addCookies([done.cookie]);
    const page = await context.newPage();
    await page.goto("/teams");
    await expect(page).toHaveURL(/\/teams$/);
    const remembered = (await context.cookies()).find(cookie => cookie.name === ONBOARDED_COOKIE);
    expect(remembered).toMatchObject({ value: onboardedCookieValue(done.userId, secret()), httpOnly: true, sameSite: "Lax" });

    // A user who has not finished setup is still sent to /onboarding with a tampered cookie,
    // or with a valid cookie issued to someone else.
    await context.clearCookies();
    await context.addCookies([pending.cookie]);
    for (const value of [`${pending.userId}.forged`, onboardedCookieValue(done.userId, secret())]) {
      await context.addCookies([{ name: ONBOARDED_COOKIE, value, url: "http://127.0.0.1:3100" }]);
      await page.goto("/teams");
      await expect(page).toHaveURL(/\/onboarding$/);
    }
    // The cookie is only a cache of the API's answer: once this deployment issues it for the user,
    // the page gate trusts it instead of asking the API again.
    await context.addCookies([{ name: ONBOARDED_COOKIE, value: onboardedCookieValue(pending.userId, secret()), url: "http://127.0.0.1:3100" }]);
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/settings$/);
  } finally { await context.close(); await done.remove(); await pending.remove(); }
});

test("when the setup check fails, signed-in pages still load and the landing Dashboard link still works", async ({ browser }) => {
  const user = await createTestSession("Check fails");
  // Each fault gets its own context, closed before its fault is cleared. The pages prefetch their
  // sidebar links in the background, and the page gate checks setup for each prefetch; one that
  // reached the API after the fault was cleared would otherwise put the cookie in the jar the next
  // fault is checked with.
  const signedIn = async () => {
    const context = await browser.newContext({ baseURL: "http://127.0.0.1:3100" });
    await context.addCookies([user.cookie]);
    return { context, page: await context.newPage() };
  };
  try {
    // 401 is what a mismatched Auth__Issuer answers; 500 and a dropped connection cover a broken API.
    for (const fault of [{ status: 401 }, { status: 500 }, { close: true }]) {
      await failApi(user.userId, { method: "GET", path: "^/onboarding$", ...fault });
      const { context, page } = await signedIn();
      try {
        await page.goto("/");
        await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Dashboard" }).click();
        await expect(page).toHaveURL(/\/dashboard$/);
        await expect(page.getByRole("heading", { name: "Your work" })).toBeVisible();
        const response = await page.goto("/teams");
        expect(response?.status(), JSON.stringify(fault)).toBe(200);
        // Nothing was confirmed, so nothing is remembered.
        expect((await context.cookies()).some(cookie => cookie.name === ONBOARDED_COOKIE), JSON.stringify(fault)).toBe(false);
      } finally { await context.close(); }
      await clearApiFaults(user.userId);
    }
    // Once the API answers again, the check succeeds and is remembered as before.
    const { context, page } = await signedIn();
    try {
      await page.goto("/teams");
      await expect(page).toHaveURL(/\/teams$/);
      expect((await context.cookies()).some(cookie => cookie.name === ONBOARDED_COOKIE)).toBe(true);
    } finally { await context.close(); }
  } finally { await clearApiFaults(user.userId); await user.remove(); }
});
