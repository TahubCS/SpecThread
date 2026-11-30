import type { Page } from "@playwright/test";
import { addTestTeamMember, createTestSession, createTestTeam, expect, runTestSql, test } from "./fixtures";
import { clearApiFaults, failApi } from "../support/api-faults";

// Each test signs in as its own new user, so the project list starts empty. The users are
// not removed afterwards: a user who owns a project cannot be deleted, and the database is disposable.
let owner: Awaited<ReturnType<typeof createTestSession>>;
test.use({ signedIn: false });
test.beforeEach(async ({ context }) => {
  owner = await createTestSession("Project tester");
  await createTestTeam(owner.userId);
  await context.addCookies([owner.cookie]);
});
test.afterEach(() => clearApiFaults(owner.userId));

/** Creates a project through the form and returns its ID from the overview address. */
async function createProject(page: Page, name: string) {
  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill(name);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  return page.url().split("/").at(-1)!;
}

test("a new user sees no projects, creates one, and lands on its overview", async ({ page }, testInfo) => {
  await page.goto("/projects");
  await expect(page.getByRole("heading", { name: "Projects", level: 1 })).toBeVisible();
  await expect(page.getByText("Your teams have no projects yet.")).toBeVisible();

  await page.getByRole("main").getByRole("link", { name: "New project" }).click();
  await expect(page).toHaveURL(/\/projects\/new$/);
  await page.getByLabel("Project name").fill("  Checkout redesign  ");
  await page.getByRole("button", { name: "Create project" }).click();

  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Checkout redesign", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Project sections" }).getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  const details = page.getByRole("complementary", { name: "Project details" });
  await expect(details.getByText("Active")).toBeVisible();
  await expect(details.getByRole("link", { name: "Test team" })).toBeVisible();
  await expect(details.getByText("Project tester created the project")).toBeVisible();
  await expect(page.getByText("This project has no requirements yet.")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("project-overview-desktop.png"), fullPage: true });

  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Projects" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByRole("list", { name: "Test team projects" }).getByRole("link", { name: /Checkout redesign/ })).toBeVisible();
  await expect(page.getByText("1 project", { exact: true })).toBeVisible();
});

test("projects are listed by name, and other users cannot see or open them", async ({ page, browser }) => {
  const billing = await createProject(page, "Billing");
  await createProject(page, "Accounts");
  await page.goto("/projects");
  await expect(page.getByRole("list", { name: "Test team projects" }).getByRole("link")).toHaveText([/^Accounts/, /^Billing/]);

  const other = await browser.newContext();
  await other.addCookies([(await createTestSession("Other user")).cookie]);
  const otherPage = await other.newPage();
  await otherPage.goto("/projects");
  await expect(otherPage.getByText("Your teams have no projects yet.")).toBeVisible();
  for (const path of [`/projects/${billing}`, `/projects/${billing}/requirements`, `/projects/${billing}/settings/verification`, "/projects/not-a-project"]) {
    // The loading state has already started the response, so the status stays 200.
    await otherPage.goto(path);
    await expect(otherPage.getByRole("heading", { name: "Page not found" }), path).toBeVisible();
    await expect(otherPage.getByText("Billing"), path).toHaveCount(0);
  }
  await other.close();
});

test("a blank project name is rejected with a message and nothing is created", async ({ page }, testInfo) => {
  await page.goto("/projects/new");
  const name = page.getByLabel("Project name");
  await name.fill("   ");
  await page.getByRole("button", { name: "Create project" }).click();

  await expect(page.getByRole("alert").filter({ hasText: "Enter a project name." })).toBeVisible();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await page.screenshot({ path: testInfo.outputPath("project-form-error.png"), fullPage: true });
  await expect(page).toHaveURL(/\/projects\/new$/);
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page.getByText("Your teams have no projects yet.")).toBeVisible();
});

test("the create form works with the keyboard and the project fits a narrow screen", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Wait for the form to become interactive: text typed into it earlier would be reset.
  await page.goto("/projects/new", { waitUntil: "networkidle" });
  await page.getByLabel("Project name").focus();
  await page.keyboard.type("Mobile onboarding");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Team", { exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Create project" })).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: "Mobile onboarding", level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("project-overview-mobile.png"), fullPage: true });
});

test("project tabs show its requirements, planned sections keep the frame, and there is no members page", async ({ page }, testInfo) => {
  const projectId = await createProject(page, "Checkout");
  await runTestSql(`INSERT INTO public.requirements (project_id,title,description,created_by,updated_at) VALUES
      ('${projectId}','Guest checkout','','${owner.userId}',now() - interval '2 days'),
      ('${projectId}','Saved cards','','${owner.userId}',now());`);

  await page.goto(`/projects/${projectId}`);
  await expect(page.getByRole("list", { name: "Recent requirements" }).getByRole("link")).toHaveText([/^Saved cards/, /^Guest checkout/]);
  const details = page.getByRole("complementary", { name: "Project details" });
  await expect(details.getByRole("link", { name: "2" })).toHaveAttribute("href", `/projects/${projectId}/requirements`);
  await expect(details.getByText("Members")).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("project-overview-data.png"), fullPage: true });

  const tabs = page.getByRole("navigation", { name: "Project sections" });
  await page.getByRole("link", { name: "View all 2" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/requirements$`));
  await expect(tabs.getByRole("link", { name: "Requirements" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("list", { name: "Requirements" }).getByRole("link")).toHaveCount(2);

  // Membership will be managed on the team, so a project has no members page.
  await expect(tabs.getByRole("link")).toHaveText(["Overview", "Requirements", "Releases", "Documentation", "Settings"]);
  await page.goto(`/projects/${projectId}/members`);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

  await page.goto(`/projects/${projectId}/settings/audit`);
  await expect(page.getByRole("heading", { name: "Settings history", level: 1 })).toBeVisible();
  await expect(page.getByText("Product data and actions are not connected yet.")).toBeVisible();
  await expect(tabs.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Checkout" })).toBeVisible();
});

test("project settings point to the team for members and invitations, and the old pages redirect there", async ({ page }, testInfo) => {
  const projectId = await createProject(page, "Roster");
  await page.goto(`/projects/${projectId}/settings`);
  const teamLink = page.getByRole("link", { name: /Members and invitations/ });
  await expect(teamLink).toContainText("Managed on Test team");
  await page.screenshot({ path: testInfo.outputPath("project-settings-team-link.png"), fullPage: true });
  await teamLink.click();
  await expect(page).toHaveURL(/\/teams\/[0-9a-f-]{36}\/members$/);
  await expect(page.getByRole("heading", { name: "Members", level: 1 })).toBeVisible();

  // The former "if supported" placeholders: membership is the team's (ADR-031, ADR-040).
  for (const section of ["invitations", "ownership"]) {
    await page.goto(`/projects/${projectId}/settings/${section}`);
    await expect(page, section).toHaveURL(new RegExp(`/projects/${projectId}/settings$`));
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  }
  await expect(page.getByText("Product data and actions are not connected yet.")).toHaveCount(0);
});

test("the owner renames a project, and a blank name is rejected", async ({ page }, testInfo) => {
  const projectId = await createProject(page, "Old name");
  await page.getByRole("navigation", { name: "Project sections" }).getByRole("link", { name: "Settings" }).click();
  const name = page.getByLabel("Project name");
  await expect(name).toHaveValue("Old name");

  await name.fill("   ");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Enter a project name." })).toBeVisible();

  await name.fill("New name");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "New name" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("project-settings.png"), fullPage: true });
  await page.goto(`/projects/${projectId}`);
  await expect(page.getByRole("heading", { name: "New name", level: 1 })).toBeVisible();
});

test("the owner archives a project only after confirming", async ({ page }) => {
  const projectId = await createProject(page, "Sunset");
  await page.goto(`/projects/${projectId}/settings`);
  await page.getByRole("button", { name: "Archive project" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Yes, archive this project" })).toHaveCount(0);

  await page.getByRole("button", { name: "Archive project" }).click();
  await page.getByRole("button", { name: "Yes, archive this project" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByText("Your teams have no projects yet.")).toBeVisible();

  await page.goto(`/projects/${projectId}`);
  await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByText("Archived")).toBeVisible();
  await expect(page.getByText(/This project was archived on/)).toBeVisible();
  await page.goto(`/projects/${projectId}/settings`);
  await expect(page.getByText("This project is archived and can no longer be changed.")).toBeVisible();
  await expect(page.getByLabel("Project name")).toHaveCount(0);
});

test("a member who is not the owner can read the project but not change it", async ({ page, browser }) => {
  const projectId = await createProject(page, "Shared");
  const member = await createTestSession("Grace Hopper");
  await addTestTeamMember(projectId, member.userId);

  const context = await browser.newContext();
  await context.addCookies([member.cookie]);
  const memberPage = await context.newPage();
  await memberPage.goto(`/projects/${projectId}`);
  await expect(memberPage.getByRole("heading", { name: "Shared", level: 1 })).toBeVisible();
  await memberPage.goto(`/projects/${projectId}/settings`);
  await expect(memberPage.getByText("Only the team Owner or an Admin can rename or archive this project.")).toBeVisible();
  await expect(memberPage.getByLabel("Project name")).toHaveCount(0);
  await expect(memberPage.getByRole("button", { name: "Archive project" })).toHaveCount(0);
  await expect(memberPage.getByRole("link", { name: /Members and invitations/ })).toContainText("Managed on Test team");
  await context.close();
});

test("a project is created in the chosen team, only teams the user manages are offered, and projects are grouped by team", async ({ page }, testInfo) => {
  const second = await createTestTeam(owner.userId, "Payments team");
  // A team where this user is only a member is not offered.
  const other = await createTestSession("Other owner");
  const foreign = await createTestTeam(other.userId, "Another owner team");
  await runTestSql(`INSERT INTO public.team_members (team_id,user_id) VALUES ('${foreign}','${owner.userId}')`);

  await page.goto("/projects/new");
  const team = page.getByLabel("Team", { exact: true });
  await expect(team.getByRole("option")).toHaveText(["Payments team", "Test team"]);
  await page.getByLabel("Project name").fill("Refunds");
  await team.selectOption({ label: "Test team" });
  // A rejected attempt keeps the chosen team.
  await page.getByLabel("Project name").fill("   ");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Enter a project name." })).toBeVisible();
  await expect(team.getByRole("option", { selected: true })).toHaveText("Test team");
  await page.screenshot({ path: testInfo.outputPath("project-form-team.png"), fullPage: true });

  // The address can choose the team to start with, as the team's own project list does.
  await page.goto(`/teams/${second}/projects`);
  await page.getByRole("main").getByRole("link", { name: "New project" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/new\\?team=${second}$`));
  await expect(team.getByRole("option", { selected: true })).toHaveText("Payments team");
  await page.getByLabel("Project name").fill("Refunds");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "Refunds", level: 1 })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Project details" }).getByRole("link", { name: "Payments team" })).toHaveAttribute("href", `/teams/${second}`);
  await page.goto(`/teams/${second}/projects`);
  await expect(page.getByRole("table").getByRole("link", { name: "Refunds" })).toBeVisible();
  // The combined view lists every project the user can reach, grouped by team, including teams
  // they only belong to; each group opens only that team's projects.
  await runTestSql(`INSERT INTO public.projects (name,owner_user_id,team_id) VALUES ('Ledger','${other.userId}','${foreign}')`);
  await page.goto("/projects");
  await expect(page.getByText("2 projects in 2 teams", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Another owner team", "Payments team"]);
  await expect(page.getByRole("list", { name: "Payments team projects" }).getByRole("link")).toHaveText([/^Refunds/]);
  await expect(page.getByRole("list", { name: "Another owner team projects" }).getByRole("link")).toHaveText([/^Ledger/]);
  await page.screenshot({ path: testInfo.outputPath("projects-grouped.png"), fullPage: true });
  await page.getByRole("link", { name: "Open Payments team" }).click();
  await expect(page).toHaveURL(new RegExp(`/teams/${second}/projects$`));
  await expect(page.getByRole("table").getByRole("link")).toHaveText(["Refunds"]);
});

test("a user who manages no team is told why they cannot create a project", async ({ page, browser }) => {
  const projectId = await createProject(page, "Shared");
  const member = await createTestSession("Grace Hopper");
  await addTestTeamMember(projectId, member.userId);
  const context = await browser.newContext();
  await context.addCookies([member.cookie]);
  const memberPage = await context.newPage();
  await memberPage.goto("/projects/new");
  await expect(memberPage.getByText("Only a team's Owner or an Admin can create a project.")).toBeVisible();
  await expect(memberPage.getByLabel("Project name")).toHaveCount(0);
  await expect(memberPage.getByRole("main").getByRole("link", { name: "Create a team" })).toHaveAttribute("href", "/teams/new");
  await context.close();

  // An Admin may create one.
  const admin = await createTestSession("Admin user");
  await addTestTeamMember(projectId, admin.userId, "admin");
  const adminContext = await browser.newContext();
  await adminContext.addCookies([admin.cookie]);
  const adminPage = await adminContext.newPage();
  await adminPage.goto("/projects/new");
  await adminPage.getByLabel("Project name").fill("By an admin");
  await adminPage.getByRole("button", { name: "Create project" }).click();
  await expect(adminPage.getByRole("heading", { name: "By an admin", level: 1 })).toBeVisible();
  // And manage it: the settings form is there for an Admin, who did not create the first project.
  await adminPage.goto(`/projects/${projectId}/settings`);
  await expect(adminPage.getByLabel("Project name")).toHaveValue("Shared");
  await adminContext.close();
});

for (const [label, failure, message] of [
  ["says the user does not manage the team", { status: 403, body: { detail: "Only the team Owner or an Admin can do this." } }, "Only the team Owner or an Admin can create a project in this team."],
  ["no longer finds the team", { status: 404 }, "That team could not be found. Choose another."],
  ["rejects the team", { status: 400, body: { errors: { teamId: ["Choose a team."] } } }, "Choose a team."],
] as const) {
  test(`creating a project explains it next to the team when the API ${label}`, async ({ page }) => {
    await failApi(owner.userId, { method: "POST", path: "^/projects$", ...failure });
    await page.goto("/projects/new");
    await page.getByLabel("Project name").fill("Checkout");
    await page.getByRole("button", { name: "Create project" }).click();
    await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
    await expect(page.getByLabel("Team", { exact: true })).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Project name")).toHaveValue("Checkout");
    await clearApiFaults(owner.userId);
  });
}
