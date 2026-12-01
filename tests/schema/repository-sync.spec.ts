import { expect, test, type APIRequestContext } from "@playwright/test";
import { createHmac, generateKeyPairSync } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Server } from "node:http";
import { startTestDatabase } from "../../scripts/test-database.mjs";
import { startFakeGitHub } from "../../scripts/test-github.mjs";
import { startApi } from "../support/api-process";
import { migrationCount } from "../support/migrations";

// Repository sync (ADR-102): webhook deliveries and the background refreshes that follow are
// recorded per project and read at GET /projects/{id}/repository/sync. Called directly against a
// disposable database and a local stand-in for GitHub.
const issuer = "http://127.0.0.1:5101";
const gitHub = "http://127.0.0.1:5152";
const secret = "test-sync-secret";
const key = generateKeyPairSync("rsa", { modulusLength: 2048 });
let database: Awaited<ReturnType<typeof startTestDatabase>>;
let api: Awaited<ReturnType<typeof startApi>>;
let fake: Server;
let nextId = 12000;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  database = await startTestDatabase();
  await database.pool.query(`INSERT INTO public."user" (id,name,email,"emailVerified","createdAt","updatedAt") VALUES
    ('owner','Owner','owner@example.invalid',true,now(),now()),
    ('outsider','Outsider','outsider@example.invalid',true,now(),now())`);
  await database.pool.query(`INSERT INTO public.user_onboarding (user_id,completed_at) SELECT id,now() FROM public."user"`);
  const url = new URL(database.connectionString);
  fake = await startFakeGitHub({ port: 5152, appId: "891", publicKey: key.publicKey });
  api = await startApi(5151, {
    ConnectionStrings__Database: `Host=${url.hostname};Port=${url.port};Database=postgres;Username=${url.username};Password=${url.password}`,
    Auth__Issuer: issuer, GitHub__ApiBaseUrl: gitHub, GitHub__AppId: "891",
    GitHub__PrivateKey: String(key.privateKey.export({ type: "pkcs1", format: "pem" })), GitHub__WebhookSecret: secret,
  });
});
test.afterAll(async () => {
  api?.stop();
  await new Promise(resolve => fake ? fake.close(resolve) : resolve(undefined));
  await database?.stop();
});

async function as(request: APIRequestContext, sub: string) {
  const minted = await request.post(`${issuer}/sign`, { data: { claims: { sub } } });
  const headers = { authorization: `Bearer ${(await minted.json()).token}` };
  const url = (path: string) => `${api.baseURL}${path}`;
  return {
    get: (path: string) => request.get(url(path), { headers }),
    post: (path: string, data?: object) => request.post(url(path), { headers, data }),
  };
}

function deliver(request: APIRequestContext, event: string, payload: object) {
  const body = JSON.stringify(payload);
  return request.post(`${api.baseURL}/github/webhooks`, {
    headers: {
      "content-type": "application/json", "x-github-event": event, "x-github-delivery": crypto.randomUUID(),
      "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`,
    },
    data: body,
  });
}

type SyncEvent = { kind: string; gitHubEvent: string | null; requirementId: string | null; requirementTitle: string | null; result: string; refreshes: number | null; failure: string | null };
type Sync = { repository: string | null; lastDeliveryAt: string | null; failuresLast24Hours: number; events: SyncEvent[]; more: boolean };

/** A project with one requirement linking issue #4 of a connected repository. */
async function setUp(request: APIRequestContext) {
  const owner = await as(request, "owner");
  const team = await (await owner.post("/teams", { name: `Sync team ${nextId}` })).json();
  const project = await (await owner.post("/projects", { name: "Shop", teamId: team.id })).json();
  const [installationId, repositoryId] = [nextId++, nextId++];
  await request.put(`${gitHub}/__github/users/seed-${installationId}`, { data: { installations: [{ id: installationId, repositories: [{ id: repositoryId, owner: "acme", name: "web" }] }] } });
  await request.put(`${gitHub}/__github/repositories/${repositoryId}/items`, { data: { items: [
    { number: 4, title: "Guests cannot pay", state: "open", user: "ada", created_at: "2026-09-01T10:00:00Z", updated_at: "2026-09-02T10:00:00Z" },
  ] } });
  await database.pool.query(`INSERT INTO public.project_repositories (project_id,installation_id,repository_id,owner,name,is_private,connected_by)
    VALUES ($1,$2,$3,'acme','web',false,'owner')`, [project.id, installationId, repositoryId]);
  const requirement = await (await owner.post(`/projects/${project.id}/requirements`, { title: "Guest pays", acceptanceCriteria: ["Done"] })).json();
  expect((await owner.post(`/requirements/${requirement.id}/evidence`, { reference: "4" })).status()).toBe(201);
  const sync = async () => (await (await owner.get(`/projects/${project.id}/repository/sync`)).json()) as Sync;
  const repository = { repository: { id: repositoryId }, installation: { id: installationId } };
  return { owner, projectId: project.id as string, requirementId: requirement.id as string, repositoryId, repository, sync };
}

test("a delivery and the refresh it starts are recorded, newest first, for every member to read", async ({ request }) => {
  const { owner, projectId, requirementId, repository, sync } = await setUp(request);
  expect(await sync()).toEqual({ repository: "acme/web", lastDeliveryAt: null, failuresLast24Hours: 0, events: [], more: false });

  expect((await deliver(request, "issues", { action: "closed", issue: { number: 4 }, ...repository })).status()).toBe(202);
  await expect.poll(async () => (await sync()).events.map(event => `${event.kind}:${event.result}`), { timeout: 15_000 })
    .toEqual(["refresh:saved", "delivery:queued"]);
  const recorded = await sync();
  expect(recorded.events[0]).toMatchObject({ requirementId, requirementTitle: "Guest pays", failure: null, gitHubEvent: null, refreshes: null });
  expect(recorded.events[1]).toMatchObject({ gitHubEvent: "issues", refreshes: 1, requirementId: null });
  expect(recorded.lastDeliveryAt).not.toBeNull();
  expect(recorded.failuresLast24Hours).toBe(0);

  // A delivery about something nothing links is still recorded as heard.
  expect((await deliver(request, "issues", { action: "opened", issue: { number: 99 }, ...repository })).status()).toBe(202);
  await expect.poll(async () => (await sync()).events[0], { timeout: 15_000 }).toMatchObject({ kind: "delivery", result: "received", refreshes: 0 });

  // Outsiders don't see it; signed-out callers are refused.
  expect((await (await as(request, "outsider")).get(`/projects/${projectId}/repository/sync`)).status()).toBe(404);
  expect((await request.get(`${api.baseURL}/projects/${projectId}/repository/sync`)).status()).toBe(401);
  // A member's own background refresh is recorded the same way (ADR-096).
  expect((await owner.post(`/requirements/${requirementId}/evidence/refresh?background=true`)).status()).toBe(202);
  await expect.poll(async () => (await sync()).events.filter(event => event.kind === "refresh").length, { timeout: 15_000 }).toBe(2);
});

test("a refresh GitHub fails is recorded with why, and counted for the last day", async ({ request }) => {
  const { repositoryId, repository, sync } = await setUp(request);
  await request.post(`${gitHub}/__github/faults`, { data: { bearer: "installation", path: `^/repositories/${repositoryId}/issues/4$`, status: 500, times: 2 } });
  expect((await deliver(request, "issues", { action: "edited", issue: { number: 4 }, ...repository })).status()).toBe(202);
  await expect.poll(async () => (await sync()).events[0], { timeout: 15_000 }).toMatchObject({ kind: "refresh", result: "failed", failure: "unavailable" });
  expect((await sync()).failuresLast24Hours).toBe(1);
});

test("records older than 14 days are neither shown nor kept, and a project without a repository says so", async ({ request }) => {
  const { projectId, repository, sync } = await setUp(request);
  await database.pool.query(`INSERT INTO public.repository_sync_events (project_id,occurred_at,kind,github_event,result,refreshes)
    VALUES ($1, now() - interval '15 days', 'delivery', 'issues', 'received', 0)`, [projectId]);
  expect((await sync()).events).toEqual([]);
  // The next record for the project removes the old one.
  expect((await deliver(request, "issues", { action: "opened", issue: { number: 99 }, ...repository })).status()).toBe(202);
  await expect.poll(async () => (await sync()).events.length, { timeout: 15_000 }).toBe(1);
  const { rows: [old] } = await database.pool.query(`SELECT count(*)::int AS count FROM public.repository_sync_events
    WHERE project_id = $1 AND occurred_at < now() - interval '14 days'`, [projectId]);
  expect(old.count).toBe(0);

  const owner = await as(request, "owner");
  const team = await (await owner.post("/teams", { name: "Unconnected team" })).json();
  const bare = await (await owner.post("/projects", { name: "Bare", teamId: team.id })).json();
  expect(await (await owner.get(`/projects/${bare.id}/repository/sync`)).json())
    .toEqual({ repository: null, lastDeliveryAt: null, failuresLast24Hours: 0, events: [], more: false });
});

test("the migration protects the table, constrains its rows, and rolls back only it", async () => {
  const count = async (sql: string) => (await database.pool.query(sql)).rows[0].count as number;
  const { rows: [security] } = await database.pool.query(`SELECT relrowsecurity AS rls FROM pg_class WHERE relname = 'repository_sync_events'`);
  expect(security.rls).toBe(true);
  for (const role of ["anon", "authenticated"]) {
    expect(await count(`SELECT count(*)::int AS count FROM information_schema.role_table_grants
      WHERE table_name='repository_sync_events' AND grantee='${role}'`), role).toBe(0);
  }
  const { rows: [project] } = await database.pool.query("SELECT id FROM public.projects LIMIT 1");
  for (const [values, why] of [
    [`('${project.id}', now(), 'delivery', NULL, NULL, 'received', 0, NULL)`, "a delivery needs its GitHub event"],
    [`('${project.id}', now(), 'delivery', 'issues', NULL, 'saved', 0, NULL)`, "a delivery isn't saved"],
    [`('${project.id}', now(), 'refresh', NULL, NULL, 'failed', NULL, NULL)`, "a failed refresh says why"],
    [`('${project.id}', now(), 'sync', 'issues', NULL, 'received', 0, NULL)`, "an unknown kind"],
  ] as const) {
    await expect(database.pool.query(`INSERT INTO public.repository_sync_events
      (project_id,occurred_at,kind,github_event,requirement_id,result,refreshes,failure) VALUES ${values}`), why).rejects.toThrow(/check constraint/);
  }

  const history = `SELECT count(*)::int AS count FROM "__EFMigrationsHistory"`;
  const projects = await count("SELECT count(*)::int AS count FROM public.projects");
  await database.pool.query(await readFile("docs/schema/repository-sync-events-rollback.sql", "utf8"));
  expect(await count(history)).toBe(migrationCount() - 1);
  expect(await count(`SELECT count(*)::int AS count FROM pg_tables WHERE schemaname='public' AND tablename='repository_sync_events'`)).toBe(0);
  expect(await count("SELECT count(*)::int AS count FROM public.projects")).toBe(projects);
  await database.pool.query(await readFile("docs/schema/repository-sync-events.sql", "utf8"));
  expect(await count(history)).toBe(migrationCount());
});
