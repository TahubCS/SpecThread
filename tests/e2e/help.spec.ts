import { expect, test } from "./fixtures";

// US-36 (ADR-079). Help needs a signed-in user, like every page but the public ones (ADR-023).

test("the Help index lists every article, and search narrows it or says nothing matches", async ({ page }, testInfo) => {
  await page.goto("/help");
  await expect(page.getByRole("heading", { name: "Help", level: 1 })).toBeVisible();
  const articles = page.getByRole("list", { name: "Help articles" }).getByRole("listitem");
  await expect(articles).toHaveCount(8);
  await expect(page.getByRole("status")).toHaveText("8 articles");
  await page.screenshot({ path: testInfo.outputPath("help-index.png"), fullPage: true });

  const search = page.getByLabel("Search help");
  await search.fill("deploy");
  await expect(articles).toHaveCount(1);
  await expect(articles.first()).toContainText("Releases and deployments");
  await expect(page.getByRole("status")).toHaveText("1 of 8 articles");
  await search.fill("zebra");
  await expect(page.getByText("No articles match “zebra”. Try fewer or different words.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Help articles" })).toHaveCount(0);
  await search.fill("");
  await expect(articles).toHaveCount(8);
});

test("an article opens from the index, reads in sections, and links back and onward", async ({ page }, testInfo) => {
  await page.goto("/help");
  await page.getByRole("link", { name: /What "Evidence complete" means/ }).click();
  await expect(page).toHaveURL(/\/help\/evidence-complete$/);
  await expect(page.getByRole("heading", { name: "What \"Evidence complete\" means", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "The rule", level: 2 })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Evidence complete is shown separately from Accepted.");
  await expect(page.getByRole("navigation", { name: "Settings navigation" }).getByRole("link", { name: "Help", exact: true }))
    .toHaveAttribute("aria-current", "page");
  await page.screenshot({ path: testInfo.outputPath("help-article.png"), fullPage: true });

  await page.getByRole("navigation", { name: "Related" }).getByRole("link", { name: "Releases and deployments" }).click();
  await expect(page).toHaveURL(/\/help\/releases$/);
  await page.getByRole("link", { name: "All help articles" }).click();
  await expect(page).toHaveURL(/\/help$/);
});

test("the Glossary article explains every term, and an unknown article is not found", async ({ page }) => {
  await page.goto("/help/glossary");
  for (const term of ["Pull request:", "Check passed:", "Evidence complete:", "Accepted:"]) {
    await expect(page.getByText(term)).toBeVisible();
  }
  const response = await page.goto("/help/example-article");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("help works with the keyboard and fits a narrow screen", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/help");
  await page.getByLabel("Search help").fill("roles");
  await page.getByLabel("Search help").press("Tab");
  await expect(page.getByRole("link", { name: /Team roles and permissions/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/help\/team-roles$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("help-mobile.png"), fullPage: true });
});
