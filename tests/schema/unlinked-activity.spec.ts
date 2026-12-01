import { expect, test, type APIRequestContext } from "@playwright/test";
import { generateKeyPairSync } from "node:crypto";
import type { Server } from "node:http";
import { startTestDatabase } from "../../scripts/test-database.mjs";
import { startFakeGitHub } from "../../scripts/test-github.mjs";
import { startApi } from "../support/api-process";

// Unlinked GitHub activity (ADR-087, US-54): the connected repository's most recently updated
// issues and pull requests that no active requirement links. Called directly against a
// disposable database and a local stand-in for GitHub.
const issuer = "http://127.0.0.1:5101";
const gitHub = "http://127.0.0.1:5146";
const key = generateKeyPairSync("rsa", { modulusLength: 2048 });
let database: Awaited<ReturnType<typeof startTestDatabase>>;
let api: Awaited<ReturnType<typeof startApi>>;
let fake: Server;
let nextId = 9500;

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
  fake = await startFakeGitHub({ port: 5146, appId: "890", publicKey: key.publicKey });
  api = await startApi(5147, {
    ConnectionStrings__Database: `Host=${url.hostname};Port=${url.port};Database=postgres;Username=${url.username};Password=${url.password}`,
    Auth__Issuer: issuer, GitHub__ApiBaseUrl: gitHub, GitHub__AppId: "890",
    GitHub__PrivateKey: String(key.privateKey.export({ type: "pkcs1", format: "pem" })),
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

const item = (number: number, title: string, updated: string, extra: object = {}) =>
  ({ number, title, state: "open", user: "ada", created_at: "2026-09-01T10:00:00Z", updated_at: updated, ...extra });

/** A project with an Observer, two requirements, and a connected repository GitHub knows with these items. */
async function setUp(request: APIRequestContext, connected = true) {
  const owner = await as(request, "owner");
  const team = await (await owner.post("/teams", { name: `Unlinked team ${nextId}` })).json();
  // Fixture-only membership. In the product a person joins a team by accepting an invitation.
  await database.pool.query("INSERT INTO public.team_members (team_id,user_id,role) VALUES ($1,'observer','observer')", [team.id]);
  const project = await (await owner.post("/projects", { name: "Shop", teamId: team.id })).json();
  const [installationId, repositoryId] = [nextId++, nextId++];
  await request.put(`${gitHub}/__github/users/seed-${installationId}`, { data: { installations: [{ id: installationId, repositories: [{ id: repositoryId, owner: "acme", name: "web" }] }] } });
  await request.put(`${gitHub}/__github/repositories/${repositoryId}/items`, { data: { items: [
    item(1, "Old cleanup", "2026-09-01T10:00:00Z", { state: "closed", closed_at: "2026-09-01T10:00:00Z" }),
    item(4, "Guests cannot pay", "2026-09-03T10:00:00Z"),
    item(7, "Refactor cart", "2026-09-09T10:00:00Z", { pull: true, user: "grace", commits: [] }),
    item(8, "Retired idea", "2026-09-05T10:00:00Z"),
    item(9, "Add guest checkout", "2026-09-07T10:00:00Z", { pull: true, state: "closed", merged: true, closed_at: "2026-09-07T10:00:00Z", commits: [] }),
  ] } });
  if (connected) {
    await database.pool.query(`INSERT INTO public.project_repositories (project_id,installation_id,repository_id,owner,name,is_private,connected_by)
      VALUES ($1,$2,$3,'acme','web',false,'owner')`, [project.id, installationId, repositoryId]);
  }
  const create = async (title: string) => (await (await owner.post(`/projects/${project.id}/requirements`, { title, acceptanceCriteria: ["Done"] })).json()).id as string;
  return { owner, projectId: project.id as string, repositoryId, active: await create("Guest pays"), retired: await create("Retired") };
}

type Unlinked = { repository: string; checked: number; items: { number: number; kind: string; title: string; state: string; author: string | null; url: string; updatedAt: string | null }[] };

test("lists recently updated issues and pull requests no active requirement links, newest first", async ({ request }) => {
  const { owner, projectId, active, retired } = await setUp(request);
  const path = `/projects/${projectId}/repository/unlinked`;
  const before = (await (await owner.get(path)).json()) as Unlinked;
  expect(before).toMatchObject({ repository: "acme/web", checked: 5 });
  expect(before.items.map(entry => entry.number)).toEqual([7, 9, 8, 4, 1]);
  expect(before.items[0]).toEqual({
    number: 7, kind: "pull_request", title: "Refactor cart", state: "open", author: "grace",
    url: "https://github.com/acme/web/pull/7", updatedAt: "2026-09-09T10:00:00+00:00",
  });
  expect(before.items[1]).toMatchObject({ number: 9, state: "merged" });

  // Linked by an active requirement: left out. Linked only by an archived one: still unlinked.
  for (const reference of ["4", "9"]) expect((await owner.post(`/requirements/${active}/evidence`, { reference })).status(), reference).toBe(201);
  expect((await owner.post(`/requirements/${retired}/evidence`, { reference: "8" })).status()).toBe(201);
  expect((await owner.post(`/requirements/${retired}/archive`)).status()).toBe(200);
  const after = (await (await owner.get(path)).json()) as Unlinked;
  expect(after.checked).toBe(5);
  expect(after.items.map(entry => entry.number)).toEqual([7, 8, 1]);

  // Every member reads it, Observers included; someone outside the team doesn't see the project.
  const observer = await as(request, "observer");
  expect(((await (await observer.get(path)).json()) as Unlinked).items.map(entry => entry.number)).toEqual([7, 8, 1]);
  expect((await (await as(request, "outsider")).get(path)).status()).toBe(404);
  expect((await owner.get(`/projects/${crypto.randomUUID()}/repository/unlinked`)).status()).toBe(404);
});

test("without a connected repository or a readable GitHub, says so instead of listing", async ({ request }) => {
  const unconnected = await setUp(request, false);
  const none = await unconnected.owner.get(`/projects/${unconnected.projectId}/repository/unlinked`);
  expect(none.status()).toBe(409);
  expect((await none.json()).detail).toBe("Connect a GitHub repository to this project first.");

  const { owner, projectId } = await setUp(request);
  const path = `/projects/${projectId}/repository/unlinked`;
  const fault = (data: object) => request.post(`${gitHub}/__github/faults`, { data });
  await fault({ bearer: "installation", path: "^/search/issues$", status: 500, times: 1 });
  expect((await owner.get(path)).status()).toBe(502);
  // An answer that isn't a list of issues is refused rather than shown.
  await fault({ bearer: "installation", path: "^/search/issues$", status: 200, body: { items: [{ number: "7" }] }, times: 1 });
  expect((await owner.get(path)).status()).toBe(502);
  // A repository GitHub can no longer search (422) shows nothing rather than failing.
  await fault({ bearer: "installation", path: "^/search/issues$", status: 422, body: { message: "Validation Failed" }, times: 1 });
  expect(await (await owner.get(path)).json()).toEqual({ repository: "acme/web", checked: 0, items: [] });
  expect(((await (await owner.get(path)).json()) as Unlinked).checked).toBe(5);
});
