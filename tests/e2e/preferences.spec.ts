import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { createTestSession, createTestTeam, expect, runTestSql, test } from "./fixtures";
import { clearApiFaults, failApi } from "../support/api-faults";

// US-37 (ADR-075). Each test signs in as its own new user, so preferences start at the defaults.
let user: Awaited<ReturnType<typeof createTestSession>>;
let teamId: string;
test.use({ signedIn: false });
test.beforeEach(async ({ context }) => {
  user = await createTestSession("Preferences tester");
  teamId = await createTestTeam(user.userId, "Product");
  await context.addCookies([user.cookie]);
});
test.afterEach(() => clearApiFaults(user.userId));

async function save(page: Page, choices: { timeZone?: string; start?: string; archived?: boolean }) {
  await page.goto("/settings");
  if (choices.timeZone) await page.getByLabel("Time zone").selectOption(choices.timeZone);
  if (choices.start) await page.getByLabel("Start page").selectOption({ label: choices.start });
  if (choices.archived !== undefined) await page.getByLabel(/Show archived requirements/).setChecked(choices.archived);
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
}

test("preferences start at the defaults, are saved, and are there on the next visit", async ({ page }, testInfo) => {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Preferences", level: 1 })).toBeVisible();
  await expect(page.getByLabel("Time zone")).toHaveValue("UTC");
  await expect(page.getByLabel("Start page")).toHaveValue("dashboard");
  await expect(page.getByLabel(/Show archived requirements/)).not.toBeChecked();
  await expect(page.getByRole("option", { name: "Product projects" })).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath("preferences.png"), fullPage: true });

  await save(page, { timeZone: "America/New_York", start: "Projects", archived: true });
  await expect(page.getByText(/^Last saved .+ (EST|EDT)$/)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Time zone")).toHaveValue("America/New_York");
  await expect(page.getByLabel("Start page")).toHaveValue("projects");
  await expect(page.getByLabel(/Show archived requirements/)).toBeChecked();
});

test("dates on pages follow the chosen time zone, and date-times name it", async ({ page }) => {
  const projectId = randomUUID();
  // 03:30 UTC on Jan 1 is still Dec 31 in New York.
  await runTestSql(`INSERT INTO public.projects (id,name,owner_user_id,team_id,created_at)
    VALUES ('${projectId}','Checkout','${user.userId}','${teamId}','2026-01-01T03:30:00Z')`);
  const details = page.getByRole("complementary", { name: "Project details" });
  await page.goto(`/projects/${projectId}`);
  await expect(details).toContainText("Jan 1, 2026");

  await save(page, { timeZone: "America/New_York" });
  await page.goto(`/projects/${projectId}`);
  await expect(details).toContainText("Dec 31, 2025");
  await page.goto(`/teams/${teamId}/projects`);
  await expect(page.getByRole("row", { name: /Checkout/ })).toContainText("Dec 31, 2025");
  // Settings pages outside a project or team follow it too.
  await page.goto("/settings/sessions");
  await expect(page.getByRole("list", { name: "Your sessions" }).getByRole("listitem").first()).toContainText(/Signed in .+ (EST|EDT) ·/);
});

test("Back to app and signing in open the chosen start page, and a team that was left falls back to the dashboard", async ({ page }) => {
  await save(page, { start: "Projects" });
  await page.getByRole("link", { name: "Back to app" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await page.goto("/login");
  await expect(page).toHaveURL(/\/projects$/);

  await save(page, { start: "Product projects" });
  await page.getByRole("link", { name: "Back to app" }).click();
  await expect(page).toHaveURL(new RegExp(`/teams/${teamId}/projects$`));

  // Fixture-only: the user stops being a member of the team they start in.
  const other = await createTestSession("New owner");
  await runTestSql(`INSERT INTO public.team_members (team_id,user_id) VALUES ('${teamId}','${other.userId}');
    UPDATE public.teams SET owner_user_id = '${other.userId}' WHERE id = '${teamId}';
    DELETE FROM public.team_members WHERE team_id = '${teamId}' AND user_id = '${user.userId}';`);
  await page.goto("/start");
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("with archived requirements shown, the Requirements tab lists them below the active ones", async ({ page }) => {
  const projectId = randomUUID();
  await runTestSql(`INSERT INTO public.projects (id,name,owner_user_id,team_id) VALUES ('${projectId}','Checkout','${user.userId}','${teamId}');
    INSERT INTO public.requirements (project_id,title,description,created_by,updated_at) VALUES ('${projectId}','Guest checkout','','${user.userId}',now());
    INSERT INTO public.requirements (project_id,title,description,created_by,updated_at,archived_at) VALUES ('${projectId}','Old coupons','','${user.userId}',now(),now());`);
  await page.goto(`/projects/${projectId}/requirements`);
  await expect(page.getByRole("list", { name: "Requirements", exact: true })).toContainText("Guest checkout");
  await expect(page.getByRole("heading", { name: /^Archived/ })).toHaveCount(0);

  await save(page, { archived: true });
  await page.goto(`/projects/${projectId}/requirements`);
  await expect(page.getByRole("list", { name: "Requirements", exact: true })).not.toContainText("Old coupons");
  const archived = page.getByRole("region", { name: /^Archived/ });
  await expect(archived.getByRole("list", { name: "Archived requirements" })).toContainText("Old coupons");
  await expect(page.getByText("1 requirement ·")).toBeVisible();
});

test("a zone the server refuses, and a failed save, keep the choices and say why", async ({ page }) => {
  await page.goto("/settings");
  // A name the form never offers, as if sent by hand.
  await page.getByLabel("Time zone").evaluate((select: HTMLSelectElement) => {
    select.add(new Option("Mars/Olympus_Mons", "Mars/Olympus_Mons"));
    select.value = "Mars/Olympus_Mons";
  });
  await page.getByLabel("Start page").selectOption("projects");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Choose a time zone from the list." })).toBeVisible();
  await expect(page.getByLabel("Start page")).toHaveValue("projects");

  await failApi(user.userId, { method: "PUT", path: "^/me/preferences$", status: 500 });
  await page.getByLabel("Time zone").selectOption("Europe/London");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Your preferences could not be saved." })).toBeVisible();
  await expect(page.getByLabel("Time zone")).toHaveValue("Europe/London");
  await expect(page.getByLabel("Start page")).toHaveValue("projects");
  await clearApiFaults(user.userId);
  await page.reload();
  await expect(page.getByLabel("Time zone")).toHaveValue("UTC");
});

test("preferences that can't be read leave other pages in UTC, and the form works on a narrow screen", async ({ page }, testInfo) => {
  const projectId = randomUUID();
  await runTestSql(`INSERT INTO public.projects (id,name,owner_user_id,team_id,created_at)
    VALUES ('${projectId}','Checkout','${user.userId}','${teamId}','2026-01-01T03:30:00Z')`);
  await save(page, { timeZone: "America/New_York" });
  await failApi(user.userId, { method: "GET", path: "^/me/preferences$", status: 500 });
  await page.goto(`/projects/${projectId}`);
  await expect(page.getByRole("complementary", { name: "Project details" })).toContainText("Jan 1, 2026");
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Page unavailable" })).toBeVisible();
  await clearApiFaults(user.userId);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings");
  await expect(page.getByLabel("Time zone")).toHaveValue("America/New_York");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("preferences-mobile.png"), fullPage: true });
});

test("a save the API is slow to answer still succeeds, as after a deploy (ADR-101)", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/settings");
  // Past the 10 seconds a read waits, as when the API's first database connection is slow.
  await failApi(user.userId, { method: "PUT", path: "^/me/preferences$", delayMs: 12_000, times: 1 });
  await page.getByLabel("Time zone").selectOption("Europe/London");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible({ timeout: 25_000 });
  // Next.js keeps an empty route announcer with the alert role on every page, so look for the error itself.
  await expect(page.getByRole("alert").filter({ hasText: "could not be saved" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Time zone")).toHaveValue("Europe/London");
});
