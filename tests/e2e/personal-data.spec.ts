import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createTestSession, createTestTeam, expect, runTestSql, test } from "./fixtures";

test("Your data downloads only the signed-in caller's allowed records", async ({ page, browser }, testInfo) => {
  const caller = await createTestSession("Data export tester");
  const other = await createTestSession("Another account");
  const team = await createTestTeam(caller.userId, "Export team");
  const project = randomUUID();
  const requirement = randomUUID();
  await runTestSql(`
    INSERT INTO public.account (id,"userId","accountId","providerId","accessToken","refreshToken","idToken",password,"createdAt","updatedAt")
      VALUES ('${randomUUID()}','${caller.userId}','excluded-account-id','github','excluded-access','excluded-refresh','excluded-id-token','excluded-hash',now(),now());
    INSERT INTO public.projects (id,name,owner_user_id,team_id) VALUES ('${project}','Export project','${caller.userId}','${team}');
    INSERT INTO public.requirements (id,project_id,title,description,created_by,updated_at)
      VALUES ('${requirement}','${project}','Export requirement','','${caller.userId}',now());
    INSERT INTO public.requirement_comments (requirement_id,author_id,body)
      VALUES ('${requirement}','${caller.userId}','Caller comment'), ('${requirement}','${other.userId}','Other person comment');
    INSERT INTO public.requirement_reviews (requirement_id,decision,note,requirement_version,evidence,decided_by)
      VALUES ('${requirement}','rejected','Caller decision',1,'[]','${caller.userId}'),
             ('${requirement}','rejected','Other person decision',1,'[]','${other.userId}');
  `);
  await page.context().addCookies([caller.cookie]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings/data");
  await expect(page.getByRole("heading", { name: "Your data", exact: true })).toBeVisible();
  await expect(page.getByText("Account deletion is currently unavailable.")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("your-data-mobile.png"), fullPage: true });
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data (JSON)" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("specthread-personal-data.json");
  const raw = await readFile((await download.path())!, "utf8");
  const data = JSON.parse(raw);
  expect(data).toMatchObject({
    profile: { id: caller.userId, name: "Data export tester" },
    signInMethods: ["GitHub"],
    memberships: [{ teamId: team, teamName: "Export team", role: "owner" }],
    preferences: { theme: "light", commentEmails: true },
    comments: [{ body: "Caller comment" }],
    decisions: [{ note: "Caller decision" }],
  });
  for (const excluded of ["excluded-", "Other person", other.userId]) expect(raw).not.toContain(excluded);
  const guest = await browser.newContext();
  try {
    const response = await guest.request.get(new URL("/api/me/data", page.url()).href);
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toContain("no-store");
  } finally {
    await guest.close();
  }
});
