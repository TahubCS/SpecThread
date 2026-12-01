import { expect, test, type APIRequestContext } from "@playwright/test";
import { startTestDatabase } from "../../scripts/test-database.mjs";
import { startApi } from "../support/api-process";

// Per-user write limits (ADR-097), against an API started with low limits and a disposable database.
// Every other test runs the API with limits too high to reach.
const issuer = "http://127.0.0.1:5101";
let database: Awaited<ReturnType<typeof startTestDatabase>>;
let api: Awaited<ReturnType<typeof startApi>>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  database = await startTestDatabase();
  await database.pool.query(`INSERT INTO public."user" (id,name,email,"emailVerified","createdAt","updatedAt") VALUES
    ('busy','Busy','busy@example.invalid',true,now(),now()),
    ('calm','Calm','calm@example.invalid',true,now(),now()),
    ('chatty','Chatty','chatty@example.invalid',true,now(),now())`);
  await database.pool.query(`INSERT INTO public.user_onboarding (user_id,completed_at) SELECT id,now() FROM public."user"`);
  const url = new URL(database.connectionString);
  api = await startApi(5150, {
    ConnectionStrings__Database: `Host=${url.hostname};Port=${url.port};Database=postgres;Username=${url.username};Password=${url.password}`,
    Auth__Issuer: issuer, RateLimits__WritesPerMinute: "8", RateLimits__CommentsPerMinute: "2",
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

test("each user's writes are limited per minute, while reads and other users carry on", async ({ request }) => {
  const busy = await as(request, "busy");
  for (let index = 0; index < 8; index++) expect((await busy.post("/teams", { name: `Busy team ${index}` })).status(), String(index)).toBe(201);

  const refused = await busy.post("/teams", { name: "One too many" });
  expect(refused.status()).toBe(429);
  expect(Number(refused.headers()["retry-after"])).toBeGreaterThan(0);
  expect((await refused.json()).detail).toBe("You're making changes too quickly. Wait a minute and try again.");
  // Nothing was created by the refused write.
  expect((await (await busy.get("/teams")).json()).map((team: { name: string }) => team.name)).not.toContain("One too many");

  // Reads aren't limited, and another user's writes are counted apart.
  for (let index = 0; index < 10; index++) expect((await busy.get("/teams")).status()).toBe(200);
  expect((await (await as(request, "calm")).post("/teams", { name: "Calm team" })).status()).toBe(201);
  // Without a session a write is refused as before, not counted.
  expect((await request.post(`${api.baseURL}/teams`, { data: { name: "Nobody" } })).status()).toBe(401);
});

test("new comments have a tighter limit of their own, since each one is emailed", async ({ request }) => {
  const chatty = await as(request, "chatty");
  const team = await (await chatty.post("/teams", { name: "Chatty team" })).json();
  const project = await (await chatty.post("/projects", { name: "Talk", teamId: team.id })).json();
  const requirement = await (await chatty.post(`/projects/${project.id}/requirements`, { title: "Talk more", acceptanceCriteria: ["Done"] })).json();
  const comments = `/requirements/${requirement.id}/comments`;
  for (const body of ["First", "Second"]) expect((await chatty.post(comments, { body })).status(), body).toBe(201);

  const refused = await chatty.post(comments, { body: "Third" });
  expect(refused.status()).toBe(429);
  expect((await refused.json()).detail).toBe("You're making changes too quickly. Wait a minute and try again.");
  expect((await (await chatty.get(comments)).json()).comments.map((comment: { body: string }) => comment.body)).toEqual(["First", "Second"]);
  // The general limit (8) isn't reached: six writes so far, the refused comment included.
  expect((await chatty.put(`/requirements/${requirement.id}/milestone`, { milestone: "Sprint 1" })).status()).toBe(200);
});
