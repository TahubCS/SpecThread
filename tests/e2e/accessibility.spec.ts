import { addTestSession, createTestSession, expect, test } from "./fixtures";

test("accessibility choices apply on both devices and fit a narrow screen", async ({ page, browser }, testInfo) => {
  const user = await createTestSession("Accessibility tester");
  await page.context().addCookies([user.cookie]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings/accessibility");
  await expect(page.getByLabel("Reduce motion")).toHaveValue("system");
  await expect(page.getByLabel("Text size")).toHaveValue("default");
  await page.getByLabel("Reduce motion").selectOption("always");
  await page.getByLabel("Text size").selectOption("larger");
  await page.getByLabel("Always underline links").check();
  await page.getByRole("button", { name: "Save accessibility preferences" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await expect(page.getByLabel("Reduce motion")).toHaveValue("always");
  await expect(page.getByLabel("Text size")).toHaveValue("larger");
  await expect(page.getByLabel("Always underline links")).toBeChecked();
  await expect(page.locator("html")).toHaveCSS("font-size", "20px");
  await expect(page.locator(".skip-link")).toHaveCSS("text-decoration-line", "underline");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath("accessibility-mobile.png"), fullPage: true });

  const context = await browser.newContext({ reducedMotion: "no-preference" });
  try {
    await context.addCookies([(await addTestSession(user.userId)).cookie]);
    const secondPage = await context.newPage();
    const response = await secondPage.goto("/");
    expect(await response?.text()).toContain('data-motion="always"');
    expect(await response?.text()).toContain('data-text-size="larger"');
    await expect(secondPage.locator(".landing-primary").first()).toHaveCSS("transition-duration", "0s");
  } finally {
    await context.close();
  }
});
