import { expect, test, type APIRequestContext } from "@playwright/test";
import { startTestDatabase } from "../../scripts/test-database.mjs";
import { startApi } from "../support/api-process";

// A project's verification runs (ADR-089, US-56): the newest across its requirements, and one run
// by its ID. Called directly against a disposable database; nothing is read from GitHub.
const issuer = "http://127.0.0.1:5101";
let database: Awaited<ReturnType<typeof startTestDatabase>>;
let api: Awaited<ReturnType<typeof startApi>>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  database = await startTestDatabase();
  await database.pool.query(`INSERT INTO public."user" (id,name,email,"emailVerified","createdAt","updatedAt") VALUES
    ('owner','Owner','owner@example.invalid',true,now(),now()),
    ('observer','Observer','observer@example.invalid',true,now(),now()),
    ('outsider','Outsider','outsider@example.invalid',true,now(),now())`);
  await database.pool.query(`INSERT INTO public.user_onboarding (user_id,completed_at) SELECT id,now() FROM public."user"`);
  const url = new URL(database.connectionString);
  api = await startApi(5148, {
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
  return {
    get: (path: string) => request.get(`${api.baseURL}${path}`, { headers }),
    post: (path: string, data?: object) => request.post(`${api.baseURL}${path}`, { headers, data }),
  };
}

/** Records a run directly, as the start and refresh endpoints would (ADR-070). */
async function run(requirementId: string, requestedAt: string, status = "completed", result: string | null = "passed") {
  const { rows } = await database.pool.query(`INSERT INTO public.verification_runs
      (requirement_id,repository_id,workflow,branch,status,result,url,requested_by,requested_at,started_at,completed_at)
    VALUES ($1,7,'specthread-verification.yml','main',$2,$3,$4,'owner',$5,$5,$6) RETURNING id`,
  [requirementId, status, result, status === "requested" ? null : "https://github.com/acme/web/actions/runs/7", requestedAt,
    status === "completed" ? requestedAt : null]);
  return rows[0].id as string;
}

type ProjectRun = { run: { id: string; requirementId: string; status: string; result: string | null; requestedAt: string }; requirementTitle: string; requirementArchived: boolean };

test("lists the project's runs newest first with their requirement, and reads one run", async ({ request }) => {
  const owner = await as(request, "owner");
  const team = await (await owner.post("/teams", { name: "Verify team" })).json();
  await database.pool.query("INSERT INTO public.team_members (team_id,user_id,role) VALUES ($1,'observer','observer')", [team.id]);
  const project = await (await owner.post("/projects", { name: "Shop", teamId: team.id })).json();
  const other = await (await owner.post("/projects", { name: "Other", teamId: team.id })).json();
  const create = async (projectId: string, title: string) =>
    (await (await owner.post(`/projects/${projectId}/requirements`, { title, acceptanceCriteria: ["Done"] })).json()).id as string;
  const [pays, ships, elsewhere] = [await create(project.id, "Guest pays"), await create(project.id, "Order ships"), await create(other.id, "Elsewhere")];
  const first = await run(pays, "2026-09-01T10:00:00Z", "completed", "failed");
  const second = await run(ships, "2026-09-02T10:00:00Z");
  const third = await run(pays, "2026-09-03T10:00:00Z", "running", null);
  await run(elsewhere, "2026-09-04T10:00:00Z");
  expect((await owner.post(`/requirements/${ships}/archive`)).status()).toBe(200);

  const path = `/projects/${project.id}/verification/runs`;
  const listed = await (await owner.get(path)).json() as { runs: ProjectRun[]; more: boolean };
  expect(listed.more).toBe(false);
  expect(listed.runs.map(entry => [entry.run.id, entry.requirementTitle, entry.run.status, entry.run.result, entry.requirementArchived])).toEqual([
    [third, "Guest pays", "running", null, false],
    [second, "Order ships", "completed", "passed", true],
    [first, "Guest pays", "completed", "failed", false],
  ]);
  expect(listed.runs[2].run).toMatchObject({ requirementId: pays, requestedAt: "2026-09-01T10:00:00Z" });

  // One run by its ID, only within its own project.
  const one = await owner.get(`${path}/${first}`);
  expect(one.status()).toBe(200);
  expect(await one.json()).toMatchObject({ run: { id: first, result: "failed" }, requirementTitle: "Guest pays", requirementArchived: false });
  expect((await owner.get(`/projects/${other.id}/verification/runs/${first}`)).status()).toBe(404);
  expect((await owner.get(`${path}/${crypto.randomUUID()}`)).status()).toBe(404);

  // Every member reads them; someone outside the team doesn't see the project.
  const observer = await as(request, "observer");
  expect(((await (await observer.get(path)).json()) as { runs: ProjectRun[] }).runs).toHaveLength(3);
  expect((await observer.get(`${path}/${first}`)).status()).toBe(200);
  const outsider = await as(request, "outsider");
  expect((await outsider.get(path)).status()).toBe(404);
  expect((await outsider.get(`${path}/${first}`)).status()).toBe(404);
});

test("lists at most 100 runs and says when there are older ones", async ({ request }) => {
  const owner = await as(request, "owner");
  const team = await (await owner.post("/teams", { name: "Busy team" })).json();
  const project = await (await owner.post("/projects", { name: "Busy", teamId: team.id })).json();
  const requirement = (await (await owner.post(`/projects/${project.id}/requirements`, { title: "Busy", acceptanceCriteria: ["Done"] })).json()).id;
  const path = `/projects/${project.id}/verification/runs`;
  expect(await (await owner.get(path)).json()).toEqual({ runs: [], more: false });
  await database.pool.query(`INSERT INTO public.verification_runs (requirement_id,repository_id,workflow,branch,status,result,requested_by,requested_at)
    SELECT $1,7,'v.yml','main','completed','passed','owner',timestamptz '2026-09-01T00:00:00Z' + n * interval '1 minute' FROM generate_series(1,101) n`, [requirement]);
  const listed = await (await owner.get(path)).json() as { runs: ProjectRun[]; more: boolean };
  expect(listed.runs).toHaveLength(100);
  expect(listed.more).toBe(true);
  expect(listed.runs[0].run.requestedAt).toBe("2026-09-01T01:41:00Z");
});
