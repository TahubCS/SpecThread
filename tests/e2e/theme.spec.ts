import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { addTestSession, createTestSession, createTestTeam, expect, runTestSql, test } from "./fixtures";

async function checkTheme(page: Page, path: string, theme: "light" | "dark") {
  const response = await page.goto(path);
  expect(response?.ok(), path).toBe(true);
  expect(await response?.text()).toContain(`data-theme="${theme}"`);
  await expect(page.locator("html")).toHaveCSS("color-scheme", theme);
  await expect(page.getByRole("main").getByText(/^Loading(?:\.\.\.|…)$/)).toHaveCount(0);

  const surfaces = page.locator(".app-shell, .app-content, .landing, .public-frame:not(.landing-frame), .app-main .panel");
  await expect(surfaces.first()).toBeVisible();
  const colors = await surfaces.evaluateAll(elements => {
    const luminance = (rgb: string) => {
      const channels = (rgb.match(/[\d.]+/g) ?? []).slice(0, 3).map(value => Number(value) / 255);
      return channels.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
        .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
    };
    return elements.filter(element => element.getClientRects().length > 0).map(element => {
      const style = getComputedStyle(element);
      const foreground = luminance(style.color);
      const background = luminance(style.backgroundColor);
      const contrast = (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
      return { surface: element.className, background, contrast };
    });
  });
  for (const { surface, background, contrast } of colors) {
    const location = `${theme} at ${path} (${surface})`;
    if (theme === "dark") expect(background, location).toBeLessThan(0.2);
    else expect(background, location).toBeGreaterThan(0.72);
    expect(contrast, location).toBeGreaterThanOrEqual(4.5);
  }
}

test("light and dark apply to the main pages on the first render and on another device", async ({ page, browser }, testInfo) => {
  test.setTimeout(180_000);
  const session = await createTestSession("Theme tester");
  const teamId = await createTestTeam(session.userId);
  await page.context().addCookies([session.cookie]);
  const secondSession = await addTestSession(session.userId);
  const projectId = randomUUID();
  const requirementId = randomUUID();
  await runTestSql(`INSERT INTO public.projects (id, name, owner_user_id, team_id)
    VALUES ('${projectId}', 'Theme project', '${session.userId}', '${teamId}');
    INSERT INTO public.requirements (id, project_id, title, description, created_by, updated_at)
    VALUES ('${requirementId}', '${projectId}', 'Theme requirement', '', '${session.userId}', now())`);
  const project = `/projects/${projectId}`;
  const requirement = `${project}/requirements/${requirementId}`;
  const team = `/teams/${teamId}`;
  const paths = [
    "/", "/dashboard", "/notifications", "/reviews", "/projects", "/projects/new",
    project, `${project}/requirements`, requirement, `${requirement}/edit`, `${requirement}/evidence`,
    `${project}/reviews`, `${project}/audit`, `${project}/matrix`, `${project}/milestones`,
    `${project}/documents`, `${project}/releases`, `${project}/verification`,
    `${project}/settings`, `${project}/settings/repository`, `${project}/settings/audit`,
    "/teams", team, `${team}/members`, `${team}/projects`, `${team}/settings`,
    "/settings", "/settings/account", "/settings/accessibility", "/settings/data",
    "/settings/integrations", "/settings/notifications", "/settings/sessions",
    "/help", "/help/glossary", "/welcome", "/onboarding/project", "/onboarding/repository",
  ];

  await page.goto("/settings");
  await expect(page.getByLabel("Theme")).toHaveValue("light");
  for (const theme of ["light", "dark"] as const) {
    await page.goto("/settings");
    await page.getByLabel("Theme").selectOption(theme);
    await page.getByRole("button", { name: "Save preferences" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
    const otherDevice = await browser.newContext();
    try {
      await otherDevice.addCookies([secondSession.cookie]);
      const devicePage = await otherDevice.newPage();
      for (const path of paths) await checkTheme(devicePage, path, theme);
      await devicePage.goto("/settings");
      await expect(devicePage.getByLabel("Theme")).toHaveValue(theme);
      await devicePage.screenshot({ path: testInfo.outputPath(`preferences-${theme}.png`), fullPage: true });
      await devicePage.goto(requirement);
      await expect(devicePage.getByRole("heading", { name: "Theme requirement" })).toBeVisible();
      await devicePage.screenshot({ path: testInfo.outputPath(`requirement-${theme}.png`), fullPage: true });

      const themeCookie = (await page.context().cookies()).filter(cookie => cookie.name === "specthread-theme");
      await otherDevice.clearCookies();
      await otherDevice.addCookies(themeCookie);
      for (const path of ["/", "/login", "/signup", "/forgot-password", "/privacy", "/terms"]) {
        await checkTheme(devicePage, path, theme);
      }
    } finally {
      await otherDevice.close();
    }
  }

  await page.goto("/settings");
  await page.getByLabel("Theme").selectOption("system");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveCSS("color-scheme", colorScheme);
  }
});
