import type { Page } from "@playwright/test";
import { addTestTeamMember, createTestSession, createTestTeam, expect, runTestSql, test } from "./fixtures";

// A project's Verification page and run pages (US-56, ADR-089). Runs are recorded directly in the
// database, as starting and refreshing them through GitHub is covered by verification.spec.ts.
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
  const ids: string[] = [];
  for (const title of titles) {
    await page.goto(`/projects/${projectId}/requirements/new`);
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Criterion 1", { exact: true }).fill("Done");
    await page.getByRole("button", { name: "Create requirement" }).click();
    await expect(page).toHaveURL(/\/requirements\/[0-9a-f-]{36}$/);
    ids.push(page.url().split("/").at(-1)!);
  }
  return { projectId, ids };
}

/** Records a run as the start and refresh endpoints would, and returns its ID. */
async function recordRun(requirementId: string, requestedAt: string, status: string, result: string | null, url: string | null) {
  const id = crypto.randomUUID();
  await runTestSql(`INSERT INTO public.verification_runs (id,requirement_id,repository_id,workflow,branch,status,result,url,requested_by,requested_at,started_at,completed_at)
    VALUES ('${id}','${requirementId}',7,'specthread-verification.yml','main','${status}',${result ? `'${result}'` : "NULL"},${url ? `'${url}'` : "NULL"},
      '${owner.userId}','${requestedAt}',${status === "requested" ? "NULL" : `'${requestedAt}'`},${status === "completed" ? `'${requestedAt}'` : "NULL"})`);
  return id;
}

const runs = (page: Page) => page.getByRole("list", { name: "Verification runs" }).getByRole("listitem");
const count = (page: Page, text: string) => page.getByRole("list", { name: "Runs by outcome" }).getByRole("listitem").filter({ hasText: text });

test("a member sees every verification run in the project, counted by outcome, and opens one", async ({ page, browser }, testInfo) => {
  const { projectId, ids: [pays, ships] } = await createProject(page, ["Guest pays", "Order ships"]);
  await runTestSql(`INSERT INTO public.project_repositories (project_id,installation_id,repository_id,owner,name,is_private,connected_by)
      VALUES ('${projectId}',6,7,'acme','web',false,'${owner.userId}');
    INSERT INTO public.project_verifications (project_id,repository_id,workflow,branch,configured_by)
      VALUES ('${projectId}',7,'specthread-verification.yml','main','${owner.userId}')`);
  const failed = await recordRun(pays, "2026-09-01T10:00:00Z", "completed", "failed", "https://github.com/acme/web/actions/runs/11");
  await recordRun(ships, "2026-09-02T10:00:00Z", "completed", "passed", "https://github.com/acme/web/actions/runs/12");
  await recordRun(pays, "2026-09-03T10:00:00Z", "requested", null, null);

  await page.goto(`/projects/${projectId}`);
  await page.getByRole("link", { name: "Verification runs" }).click();
  await expect(page).toHaveURL(`/projects/${projectId}/verification`);
  await expect(page.getByRole("heading", { name: "Verification", level: 1 })).toBeVisible();
  await expect(page.getByText("Runs specthread-verification.yml on main.")).toBeVisible();
  await expect(count(page, "Check passed")).toContainText("1");
  await expect(count(page, "Check failed")).toContainText("1");
  await expect(count(page, "Requested or running")).toContainText("1");
  await expect(runs(page)).toHaveText([/Guest pays\s*Requested/, /Order ships\s*Check passed/, /Guest pays\s*Check failed/]);
  await expect(runs(page).nth(0)).toContainText("main · Danielle Lead ·");
  await page.screenshot({ path: testInfo.outputPath("project-verification.png"), fullPage: true });

  // A run's page shows its requirement, timing, and logs on GitHub.
  await runs(page).nth(2).getByRole("link", { name: "Guest pays" }).click();
  await expect(page).toHaveURL(`/projects/${projectId}/verification/${failed}`);
  await expect(page.getByRole("heading", { name: "Check failed", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the run on GitHub" })).toHaveAttribute("href", "https://github.com/acme/web/actions/runs/11");
  await expect(page.getByRole("main").getByRole("link", { name: "Guest pays" })).toHaveAttribute("href", `/projects/${projectId}/requirements/${pays}`);
  await expect(page.getByRole("main").getByText("Danielle Lead")).toBeVisible();
  // An unknown run isn't found.
  await page.goto(`/projects/${projectId}/verification/${crypto.randomUUID()}`);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

  // Observers read both pages, which fit at phone width.
  const observer = await createTestSession("Angela Instructor");
  await addTestTeamMember(projectId, observer.userId, "observer");
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: { width: 390, height: 844 } });
  await context.addCookies([observer.cookie]);
  const angela = await context.newPage();
  await angela.goto(`/projects/${projectId}/verification`);
  await expect(runs(angela)).toHaveCount(3);
  expect(await angela.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await angela.goto(`/projects/${projectId}/verification/${failed}`);
  await expect(angela.getByRole("heading", { name: "Check failed", level: 1 })).toBeVisible();
  expect(await angela.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await context.close();
});

test("without a set-up verification or any run, the page says so", async ({ page }) => {
  const { projectId } = await createProject(page, ["Guest pays"]);
  await page.goto(`/projects/${projectId}/verification`);
  await expect(page.getByText("No verification is set up for this project.")).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Set one up" })).toHaveAttribute("href", `/projects/${projectId}/settings/verification`);
  await expect(page.getByText("No verification has been run in this project yet.")).toBeVisible();
});
