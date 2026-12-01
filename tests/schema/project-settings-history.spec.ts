import { expect, test, type APIRequestContext } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { startTestDatabase } from "../../scripts/test-database.mjs";
import { startApi } from "../support/api-process";
import { migrationCount } from "../support/migrations";
import type { ProjectEvent } from "../../app/web/src/lib/project-events";

const issuer = "http://127.0.0.1:5101";
let database: Awaited<ReturnType<typeof startTestDatabase>>;
let api: Awaited<ReturnType<typeof startApi>>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  database = await startTestDatabase();
  await database.pool.query(`INSERT INTO public."user" (id,name,email,"emailVerified","createdAt","updatedAt") VALUES
    ('owner','Project owner','owner@example.invalid',true,now(),now()),
    ('admin','Project admin','admin@example.invalid',true,now(),now()),
    ('observer','Read only','observer@example.invalid',true,now(),now()),
    ('outsider','Other account','outsider@example.invalid',true,now(),now());
    INSERT INTO public.user_onboarding (user_id,completed_at) SELECT id,now() FROM public."user";`);
  const url = new URL(database.connectionString);
  api = await startApi(5149, {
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
    patch: (path: string, data: object) => request.patch(`${api.baseURL}${path}`, { headers, data }),
    post: (path: string, data?: object) => request.post(`${api.baseURL}${path}`, { headers, data }),
    delete: (path: string) => request.delete(`${api.baseURL}${path}`, { headers }),
  };
}

test("project settings record successful changes, support every member, and appear in the audit trail", async ({ request }) => {
  const [owner, admin, observer, outsider] = await Promise.all(["owner", "admin", "observer", "outsider"].map(sub => as(request, sub)));
  const team = await (await owner.post("/teams", { name: "Payment team" })).json();
  await database.pool.query(`INSERT INTO public.team_members (team_id,user_id,role) VALUES ($1,'admin','admin'),($1,'observer','observer')`, [team.id]);
  const created = await owner.post("/projects", { name: "Checkout", teamId: team.id });
  expect(created.status()).toBe(201);
  const project = await created.json();
  const path = `/projects/${project.id}`;
  const history = `${path}/settings/history`;

  expect((await observer.patch(path, { name: "Can’t rename" })).status()).toBe(403);
  expect((await owner.patch(path, { name: "  " })).status()).toBe(400);
  expect((await admin.patch(path, { name: "Payments" })).status()).toBe(200);
  expect((await admin.patch(path, { name: " Payments " })).status()).toBe(200);
  const archived = await owner.post(`${path}/archive`);
  expect(archived.status()).toBe(200);
  expect((await observer.get(history)).status()).toBe(200);
  expect((await admin.patch(path, { name: "Can’t rename an archive" })).status()).toBe(409);
  expect((await admin.post(`${path}/archive`)).status()).toBe(200);
  expect((await admin.post(`${path}/restore`)).status()).toBe(200);
  expect((await owner.post(`${path}/restore`)).status()).toBe(200);

  // Failure to insert a history record must roll back the project update as well.
  await database.pool.query("ALTER TABLE project_events ADD CONSTRAINT test_refuse_name CHECK (new_name IS DISTINCT FROM 'Refused by history')");
  try {
    expect((await admin.patch(path, { name: "Refused by history" })).status()).toBe(500);
  } finally {
    await database.pool.query("ALTER TABLE project_events DROP CONSTRAINT test_refuse_name");
  }
  expect(await (await owner.get(path)).json()).toMatchObject({ name: "Payments" });

  await database.pool.query(`DELETE FROM public.team_members WHERE team_id=$1 AND user_id='admin'`, [team.id]);
  const events: ProjectEvent[] = await (await observer.get(history)).json();
  expect(events.map(({ action, actor, projectChange }) => [action, actor, projectChange])).toEqual([
    ["restored", "admin", { actorName: "Project admin", oldName: null, newName: null, repository: null }],
    ["archived", "owner", { actorName: "Project owner", oldName: null, newName: null, repository: null }],
    ["renamed", "admin", { actorName: "Project admin", oldName: "Checkout", newName: "Payments", repository: null }],
    ["created", "owner", { actorName: "Project owner", oldName: null, newName: null, repository: null }],
  ]);
  expect(events.at(-1)?.occurredAt).toBe(project.createdAt);
  expect(events[1].occurredAt).toBe((await archived.json()).archivedAt);
  for (const event of events) expect(event.occurredAt).toMatch(/Z$/);
  expect(await (await observer.get(`${path}/audit`)).json()).toEqual(events.map(event => expect.objectContaining({
    ...event, area: "project_settings", requirementId: null, requirementTitle: null,
  })));
  expect((await outsider.get(history)).status()).toBe(404);
  expect((await admin.get(history)).status()).toBe(404);
  expect((await request.get(`${api.baseURL}${history}`)).status()).toBe(401);
  expect((await owner.patch(history, { action: "renamed" })).status()).toBe(405);
  expect((await owner.delete(history)).status()).toBe(405);
});

test("the migration backfills known creation and connection records, protects them, and rolls back only history", async () => {
  const count = async (sql: string) => (await database.pool.query(sql)).rows[0].count as number;
  const history = `SELECT count(*)::int AS count FROM "__EFMigrationsHistory"`;
  const rollback = await readFile("docs/schema/project-events-rollback.sql", "utf8");
  await database.pool.query(rollback);
  expect(await count(history)).toBe(migrationCount() - 1);
  expect(await count(`SELECT count(*)::int AS count FROM pg_tables WHERE schemaname='public' AND tablename='project_events'`)).toBe(0);

  const { rows: [project] } = await database.pool.query(`INSERT INTO projects (name,owner_user_id,team_id,created_at)
    SELECT 'Legacy Checkout','owner',id,'2026-09-01T08:00:00Z' FROM teams WHERE name='Payment team' RETURNING id`);
  await database.pool.query(`INSERT INTO project_repositories
    (project_id,installation_id,repository_id,owner,name,is_private,connected_by,connected_at)
    VALUES ($1,101,901,'acme','checkout',true,'admin','2026-09-03T08:00:00Z')`, [project.id]);
  await database.pool.query(await readFile("docs/schema/project-events.sql", "utf8"));
  expect(await count(history)).toBe(migrationCount());
  const { rows } = await database.pool.query(`SELECT action, actor, occurred_at, repository FROM project_events
    WHERE project_id=$1 ORDER BY occurred_at DESC`, [project.id]);
  expect(rows).toEqual([
    { action: "connected", actor: "admin", occurred_at: new Date("2026-09-03T08:00:00Z"), repository: "acme/checkout" },
    { action: "created", actor: "owner", occurred_at: new Date("2026-09-01T08:00:00Z"), repository: null },
  ]);
  expect(await count(`SELECT count(*)::int AS count FROM project_events WHERE action='created'`))
    .toBe(await count(`SELECT count(*)::int AS count FROM projects`));
  expect(await count(`SELECT count(*)::int AS count FROM pg_class WHERE oid='public.project_events'::regclass AND relrowsecurity`)).toBe(1);
  for (const role of ["anon", "authenticated"]) {
    expect(await count(`SELECT count(*)::int AS count FROM information_schema.role_table_grants
      WHERE table_name='project_events' AND grantee='${role}'`)).toBe(0);
  }
  for (const action of ["renamed", "connected", "invalid"]) {
    await expect(database.pool.query(`INSERT INTO project_events (project_id,action,actor,occurred_at) VALUES ($1,$2,'owner',now())`,
      [project.id, action])).rejects.toThrow(/check constraint/);
  }
  await expect(database.pool.query("DELETE FROM projects WHERE id=$1", [project.id])).rejects.toThrow(/foreign key/);
  await expect(database.pool.query(`INSERT INTO project_events (project_id,action,actor,occurred_at)
    VALUES ($1,'archived','missing',now())`, [project.id])).rejects.toThrow(/foreign key/);
  await database.pool.query(rollback);
  expect(await count(`SELECT count(*)::int AS count FROM projects WHERE name='Legacy Checkout'`)).toBe(1);
  expect(await count(`SELECT count(*)::int AS count FROM project_repositories WHERE name='checkout'`)).toBe(1);
});
