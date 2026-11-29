import { readFile } from "node:fs/promises";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { startTestDatabase } from "../../scripts/test-database.mjs";
import { startApi } from "../support/api-process";

// Milestone labels, the milestone filter (ADR-053), and the team's Evidence complete rule (ADR-057),
// against a disposable PostgreSQL database. Evidence links are inserted as rows, so GitHub is not involved.
const issuer = "http://127.0.0.1:5101";
let database: Awaited<ReturnType<typeof startTestDatabase>>;
let api: Awaited<ReturnType<typeof startApi>>;
let nextNumber = 1;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  database = await startTestDatabase();
  await database.pool.query(`INSERT INTO public."user" (id,name,email,"emailVerified","createdAt","updatedAt") VALUES
    ('owner','Owner','owner@example.invalid',true,now(),now()),
    ('member','Member','member@example.invalid',true,now(),now()),
    ('outsider','Outsider','outsider@example.invalid',true,now(),now())`);
  await database.pool.query(`INSERT INTO public.user_onboarding (user_id,completed_at) SELECT id,now() FROM public."user"`);
  const url = new URL(database.connectionString);
  api = await startApi(5123, {
    ConnectionStrings__Database: `Host=${url.hostname};Port=${url.port};Database=postgres;Username=${url.username};Password=${url.password}`,
    Auth__Issuer: issuer,
  });
});
test.afterAll(async () => {
  api?.stop();
  await database?.stop();
});

async function as(request: APIRequestContext, sub: string) {
  const minted = await request.post(`${issuer}/sign`, { data: { claims: { sub } } });
  const headers = { authorization: `Bearer ${(await minted.json()).token}` };
  const url = (path: string) => `${api.baseURL}${path}`;
  return {
    get: (path: string) => request.get(url(path), { headers }),
    post: (path: string, data?: object) => request.post(url(path), { headers, data }),
    put: (path: string, data?: object) => request.put(url(path), { headers, data }),
  };
}

/** A project of the owner's team, where "member" is a member. */
async function createProject(request: APIRequestContext) {
  const owner = await as(request, "owner");
  const team = await (await owner.post("/teams", { name: "Box team" })).json();
  const project = await (await owner.post("/projects", { name: "Box", teamId: team.id })).json();
  // Fixture-only membership. In the product a person joins a team by accepting an invitation.
  await database.pool.query("INSERT INTO public.team_members (team_id,user_id) VALUES ($1,'member')", [team.id]);
  return project.id as string;
}

async function createRequirement(request: APIRequestContext, projectId: string, title: string, milestone?: string | null) {
  const created = await (await as(request, "owner")).post(`/projects/${projectId}/requirements`, { title, acceptanceCriteria: ["Done"], milestone });
  expect(created.status()).toBe(201);
  return created.json();
}

test("a requirement has at most one label, set on create or later without changing its version", async ({ request }) => {
  const projectId = await createProject(request);
  const requirement = await createRequirement(request, projectId, "Box opens", "  Sprint 1 ");
  expect(requirement.milestone).toBe("Sprint 1");
  expect((await createRequirement(request, projectId, "Box closes", "   ")).milestone).toBeNull();
  const member = await as(request, "member");
  const path = `/requirements/${requirement.id}`;

  const set = await member.put(`${path}/milestone`, { milestone: " Sprint 2 " });
  expect(set.status()).toBe(200);
  expect(await set.json()).toEqual({ milestone: "Sprint 2" });
  // Not an edit: the version and last editor stay, so a decision does not become outdated.
  expect(await (await member.get(path)).json()).toMatchObject({
    milestone: "Sprint 2", version: 1, updatedBy: "owner", updatedAt: requirement.updatedAt,
  });
  for (const milestone of [null, ""]) {
    expect(await (await member.put(`${path}/milestone`, { milestone })).json()).toEqual({ milestone: null });
  }

  const tooLong = await member.put(`${path}/milestone`, { milestone: "x".repeat(101) });
  expect(tooLong.status()).toBe(400);
  expect((await tooLong.json()).errors.milestone).toEqual(["Use at most 100 characters."]);
  const created = await (await as(request, "owner")).post(`/projects/${projectId}/requirements`, { title: "Long", acceptanceCriteria: ["Done"], milestone: "x".repeat(101) });
  expect(created.status()).toBe(400);
  expect((await created.json()).errors.milestone).toEqual(["Use at most 100 characters."]);

  expect((await (await as(request, "outsider")).put(`${path}/milestone`, { milestone: "Sprint 9" })).status()).toBe(404);
  expect((await request.put(`${api.baseURL}${path}/milestone`, { data: { milestone: "Sprint 9" } })).status()).toBe(401);
  expect((await member.post(`${path}/archive`)).status()).toBe(200);
  expect((await member.put(`${path}/milestone`, { milestone: "Sprint 9" })).status()).toBe(409);
  expect((await member.get(path)).ok()).toBe(true);
});

test("the list filters by an exact label, and the labels in use are listed in order", async ({ request }) => {
  const projectId = await createProject(request);
  const member = await as(request, "member");
  const list = async (query = "") => (await (await member.get(`/projects/${projectId}/requirements${query}`)).json())
    .map((r: { title: string; milestone: string | null }) => [r.title, r.milestone]);
  await createRequirement(request, projectId, "A", "Sprint 2");
  await createRequirement(request, projectId, "B", "Sprint 1");
  await createRequirement(request, projectId, "C", "Sprint 2");
  await createRequirement(request, projectId, "D");
  const archived = await createRequirement(request, projectId, "E", "Sprint 3");
  expect((await member.post(`/requirements/${archived.id}/archive`)).status()).toBe(200);

  expect(await list()).toEqual([["A", "Sprint 2"], ["B", "Sprint 1"], ["C", "Sprint 2"], ["D", null]]);
  expect(await list("?milestone=Sprint%202")).toEqual([["A", "Sprint 2"], ["C", "Sprint 2"]]);
  expect(await list("?milestone=%20Sprint%202%20")).toEqual([["A", "Sprint 2"], ["C", "Sprint 2"]]);
  expect(await list("?milestone=sprint%202")).toEqual([]);
  expect(await list("?milestone=")).toHaveLength(4);
  expect(await list("?archived=true&milestone=Sprint%203")).toEqual([["E", "Sprint 3"]]);
  expect(await list("?milestone=Sprint%203")).toEqual([]);

  expect(await (await member.get(`/projects/${projectId}/milestones`)).json()).toEqual(["Sprint 1", "Sprint 2"]);
  expect((await (await as(request, "outsider")).get(`/projects/${projectId}/milestones`)).status()).toBe(404);
  expect((await request.get(`${api.baseURL}/projects/${projectId}/milestones`)).status()).toBe(401);
});

test("a requirement is Evidence complete only with an issue, a merged pull request whose checks passed, and a release that includes it", async ({ request }) => {
  const projectId = await createProject(request);
  const check = (result: string) => ({ name: `ci-${result}`, result, url: null, completedAt: null, kind: "check" });
  type Link = { kind: "issue" | "pull_request" | "commit" | "release"; state?: string; checks?: unknown; contains?: number[] };
  // Inserts the links in order; a release's `contains` names the earlier links it includes by position.
  const link = async (requirementId: string, links: Link[]) => {
    const ids: string[] = [];
    for (const { kind, state, checks = null, contains } of links) {
      const number = nextNumber++;
      const identity = kind === "commit" ? { sha: number.toString(16).padStart(40, "0") }
        : kind === "release" ? { tag: `v${number}` } : { number, state: state ?? "open" };
      const row = { requirement_id: requirementId, kind, repository_id: 1, repository_owner: "acme", repository_name: "box", title: "t",
        url: "https://github.com/acme/box", github_created_at: new Date(), github_updated_at: new Date(), linked_by: "owner",
        checks: checks === null ? null : JSON.stringify(checks),
        contains: contains === undefined ? null : JSON.stringify(Object.fromEntries(ids.map((id, index) => [id, contains.includes(index)]))),
        ...identity };
      const names = Object.keys(row);
      const { rows: [inserted] } = await database.pool.query(
        `INSERT INTO public.requirement_evidence (${names.join(",")}) VALUES (${names.map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`,
        Object.values(row));
      ids.push(inserted.id);
    }
  };
  const passed = [check("passed")];
  const issue: Link = { kind: "issue" };
  const merged = (checks: unknown = passed): Link => ({ kind: "pull_request", state: "merged", checks });
  const released = (...positions: number[]): Link => ({ kind: "release", contains: positions });
  const cases: [string, Link[], string[]][] = [
    ["no evidence", [], ["issue", "merged_pull_request", "passing_checks", "release"]],
    ["only an issue", [issue], ["merged_pull_request", "passing_checks", "release"]],
    ["complete", [issue, merged(), released(1)], []],
    ["a closed issue counts", [{ kind: "issue", state: "closed" }, merged(), released(1)], []],
    ["no issue", [merged(), released(0)], ["issue"]],
    ["an open pull request does not count", [issue, { kind: "pull_request", checks: passed }, released(1)],
      ["merged_pull_request", "passing_checks", "release"]],
    ["a commit does not count", [issue, { kind: "commit", checks: passed }, released(1)],
      ["merged_pull_request", "passing_checks", "release"]],
    ["unreadable checks", [issue, merged(null), released(1)], ["passing_checks"]],
    ["no checks", [issue, merged([]), released(1)], ["passing_checks"]],
    ["only skipped", [issue, merged([check("skipped")]), released(1)], ["passing_checks"]],
    ["passed, skipped, and neutral", [issue, merged([check("passed"), check("skipped"), check("neutral")]), released(1)], []],
    ["one failed", [issue, merged([check("passed"), check("failed")]), released(1)], ["passing_checks"]],
    ["one running", [issue, merged([check("passed"), check("running")]), released(1)], ["passing_checks"]],
    ["one cancelled", [issue, merged([check("passed"), check("cancelled")]), released(1)], ["passing_checks"]],
    // Only the newest run of each check counts (ADR-063); earlier runs are history.
    ["a failed run passed on re-run", [issue, merged([{ ...check("failed"), superseded: true }, check("passed")]), released(1)], []],
    ["a passed run failed on re-run", [issue, merged([{ ...check("passed"), superseded: true }, check("failed")]), released(1)], ["passing_checks"]],
    ["only superseded runs passed", [issue, merged([{ ...check("passed"), superseded: true }]), released(1)], ["passing_checks"]],
    ["no release", [issue, merged()], ["release"]],
    ["a release without the pull request", [issue, merged(), released()], ["release"]],
    ["a release not yet compared", [issue, merged(), { kind: "release" }], ["release"]],
    ["checks failed and no release", [issue, merged([check("failed")])], ["passing_checks", "release"]],
    ["two merged, one failed", [issue, merged(), merged([check("failed")]), released(1, 2)], ["passing_checks"]],
    ["two merged, one released", [issue, merged(), merged(), released(1)], ["release"]],
    ["two merged, each in its own release", [issue, merged(), merged(), released(1), released(2)], []],
    ["failing commits and open pull requests do not block",
      [issue, merged(), { kind: "commit", checks: [check("failed")] }, { kind: "pull_request", checks: null }, released(1)], []],
  ];
  const ids: Record<string, string> = {};
  for (const [title, links] of cases) {
    const requirement = await createRequirement(request, projectId, title, "Sprint 1");
    ids[title] = requirement.id;
    await link(requirement.id, links);
  }
  const status = (missing: string[]) => ({ evidenceComplete: missing.length === 0, evidenceMissing: missing });
  const member = await as(request, "member");
  const listed = await (await member.get(`/projects/${projectId}/requirements?milestone=Sprint%201`)).json();
  expect(Object.fromEntries(listed.map((r: { title: string; evidenceComplete: boolean; evidenceMissing: string[] }) =>
    [r.title, { evidenceComplete: r.evidenceComplete, evidenceMissing: r.evidenceMissing }])))
    .toEqual(Object.fromEntries(cases.map(([title, , missing]) => [title, status(missing)])));
  // The requirement itself carries the same status.
  for (const [title, , missing] of cases) {
    expect(await (await member.get(`/requirements/${ids[title]}`)).json(), title).toMatchObject(status(missing));
  }

  // So does every other response that returns one requirement: create, edit, archive, and restore.
  const created = await member.post(`/projects/${projectId}/requirements`, { title: "New", acceptanceCriteria: ["Done"] });
  expect(created.status()).toBe(201);
  expect(await created.json()).toMatchObject(status(["issue", "merged_pull_request", "passing_checks", "release"]));
  // Edited with a part still missing, so a response that claims nothing missing is caught.
  const before = await (await member.get(`/requirements/${ids["no issue"]}`)).json();
  const edited = await member.put(`/requirements/${ids["no issue"]}`, { title: "no issue", description: "Edited",
    acceptanceCriteria: before.acceptanceCriteria.map((c: { text: string }) => c.text), documentIds: [], version: before.version });
  expect(edited.status()).toBe(200);
  expect(await edited.json()).toMatchObject({ description: "Edited", ...status(["issue"]) });
  const archived = await member.post(`/requirements/${ids["no issue"]}/archive`);
  expect(archived.status()).toBe(200);
  expect(await archived.json()).toMatchObject({ archivedAt: expect.any(String), ...status(["issue"]) });
  const restored = await member.post(`/requirements/${ids["no issue"]}/restore`);
  expect(restored.status()).toBe(200);
  expect(await restored.json()).toMatchObject({ archivedAt: null, ...status(["issue"]) });
});

test("a release recorded for the project that contains the merged pull request also meets the release part (ADR-069)", async ({ request }) => {
  const projectId = await createProject(request);
  const otherProject = await createProject(request);
  const requirement = await createRequirement(request, projectId, "Recorded release");
  const insert = async (kind: string, extra: Record<string, unknown>) => {
    const row = { requirement_id: requirement.id, kind, repository_id: 1, repository_owner: "acme", repository_name: "box", title: "t",
      url: "https://github.com/acme/box", github_created_at: new Date(), github_updated_at: new Date(), linked_by: "owner", ...extra };
    const names = Object.keys(row);
    const { rows: [inserted] } = await database.pool.query(
      `INSERT INTO public.requirement_evidence (${names.join(",")}) VALUES (${names.map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`, Object.values(row));
    return inserted.id as string;
  };
  await insert("issue", { number: nextNumber++, state: "open" });
  const pull = await insert("pull_request", { number: nextNumber++, state: "merged",
    checks: JSON.stringify([{ name: "ci", result: "passed", url: null, completedAt: null, kind: "check" }]) });
  const record = (project: string, tag: string, contains: Record<string, boolean>) => database.pool.query(
    `INSERT INTO public.project_releases (project_id,repository_id,tag,name,sha,url,prerelease,published_at,environment,deployed_on,recorded_by,contains,compared_at)
     VALUES ($1,1,$2,$2,$3,'https://github.com/acme/box/releases/tag/x',false,now(),'Production',current_date,'owner',$4,now())`,
    [project, tag, "a".repeat(40), JSON.stringify(contains)]);
  const owner = await as(request, "owner");
  const status = async () => {
    const listed = (await (await owner.get(`/projects/${projectId}/requirements`)).json())
      .find((r: { id: string }) => r.id === requirement.id);
    const single = await (await owner.get(`/requirements/${requirement.id}`)).json();
    expect(single.evidenceMissing).toEqual(listed.evidenceMissing);
    return listed.evidenceMissing as string[];
  };
  expect(await status()).toEqual(["release"]);
  // A recorded release that doesn't contain it, or one recorded for another project, doesn't count.
  await record(projectId, "v1", { [pull]: false });
  await record(otherProject, "v2", { [pull]: true });
  expect(await status()).toEqual(["release"]);
  // One that GitHub found contains it does, in any environment, without linking it on the requirement.
  await record(projectId, "v3", { [pull]: true });
  expect(await status()).toEqual([]);
});

test("requirements that link the same pull request are flagged with its number, within one project and repository (US-18)", async ({ request }) => {
  const projectId = await createProject(request);
  const otherProject = await createProject(request);
  const [first, second, third, archived, elsewhere] = (await Promise.all([
    createRequirement(request, projectId, "First"), createRequirement(request, projectId, "Second"),
    createRequirement(request, projectId, "Third"), createRequirement(request, projectId, "Archived"),
    createRequirement(request, otherProject, "Elsewhere"),
  ])).map(requirement => requirement.id);
  const pull = (requirementId: string, number: number, repositoryId = 1) => database.pool.query(
    `INSERT INTO public.requirement_evidence (requirement_id,kind,repository_id,repository_owner,repository_name,number,state,title,url,
      github_created_at,github_updated_at,linked_by) VALUES ($1,'pull_request',$2,'acme','box',$3,'merged','t','https://github.com/acme/box',now(),now(),'owner')`,
    [requirementId, repositoryId, number]);
  await pull(first, 9); await pull(second, 9);           // shared
  await pull(first, 12); await pull(archived, 12);       // shared with an archived requirement
  await pull(third, 20); await pull(elsewhere, 20);      // another project's link doesn't count
  await pull(third, 21); await pull(second, 21, 2);      // the same number in another repository is another pull request
  await database.pool.query(`INSERT INTO public.requirement_evidence (requirement_id,kind,repository_id,repository_owner,repository_name,number,state,title,url,
    github_created_at,github_updated_at,linked_by) VALUES ($1,'issue',1,'acme','box',9,'open','t','https://github.com/acme/box',now(),now(),'owner')`, [third]);
  await (await as(request, "owner")).post(`/requirements/${archived}/archive`);

  const owner = await as(request, "owner");
  const listed = await (await owner.get(`/projects/${projectId}/requirements`)).json();
  expect(Object.fromEntries(listed.map((r: { title: string; sharedPullRequests: number[] }) => [r.title, r.sharedPullRequests])))
    .toEqual({ First: [9, 12], Second: [9], Third: [] });
  const archivedList = await (await owner.get(`/projects/${projectId}/requirements?archived=true`)).json();
  expect(archivedList.map((r: { sharedPullRequests: number[] }) => r.sharedPullRequests)).toEqual([[12]]);
  expect((await (await owner.get(`/projects/${otherProject}/requirements`)).json())[0].sharedPullRequests).toEqual([]);
});

test("the migration constrains labels, and its rollback removes only the column", async () => {
  const count = async (sql: string) => (await database.pool.query(sql)).rows[0].count;
  const { rows: [requirement] } = await database.pool.query("SELECT id FROM public.requirements ORDER BY created_at LIMIT 1");
  for (const milestone of ["", " Sprint 1", "Sprint 1 ", "x".repeat(101)]) {
    await expect(database.pool.query("UPDATE public.requirements SET milestone = $1 WHERE id = $2", [milestone, requirement.id]), JSON.stringify(milestone))
      .rejects.toThrow(/check constraint|too long/);
  }
  await database.pool.query("UPDATE public.requirements SET milestone = 'Sprint 1' WHERE id = $1", [requirement.id]);

  const history = await count(`SELECT count(*)::int AS count FROM "__EFMigrationsHistory"`);
  const requirements = await count("SELECT count(*)::int AS count FROM public.requirements");
  // Newest first: the follow-up tables come after this migration.
  await database.pool.query(await readFile("docs/schema/requirement-follow-ups-rollback.sql", "utf8"));
  await database.pool.query(await readFile("docs/schema/requirement-milestone-rollback.sql", "utf8"));
  expect(await count("SELECT count(*)::int AS count FROM information_schema.columns WHERE table_name='requirements' AND column_name='milestone'")).toBe(0);
  expect(await count("SELECT count(*)::int AS count FROM public.requirements")).toBe(requirements);
  expect(await count(`SELECT count(*)::int AS count FROM "__EFMigrationsHistory"`)).toBe(history - 2);
});
