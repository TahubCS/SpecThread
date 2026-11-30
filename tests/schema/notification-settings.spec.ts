import { expect, test, type APIRequestContext } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { startTestDatabase } from "../../scripts/test-database.mjs";
import { startApi } from "../support/api-process";

// A user's own notification settings (US-39, ADR-080), and the members list the comment emails
// are chosen from, called directly against a disposable PostgreSQL database.
const issuer = "http://127.0.0.1:5101";
let database: Awaited<ReturnType<typeof startTestDatabase>>;
let api: Awaited<ReturnType<typeof startApi>>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  database = await startTestDatabase();
  await database.pool.query(`INSERT INTO public."user" (id,name,email,"emailVerified","createdAt","updatedAt") VALUES
    ('ana','Ana','ana@example.invalid',true,now(),now()),
    ('ben','Ben','ben@example.invalid',true,now(),now()),
    ('cy','Cy','cy@example.invalid',true,now(),now())`);
  await database.pool.query(`INSERT INTO public.user_onboarding (user_id,completed_at) SELECT id,now() FROM public."user"`);
  const url = new URL(database.connectionString);
  api = await startApi(5142, {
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
    put: (path: string, data?: object) => request.put(`${api.baseURL}${path}`, { headers, data }),
    post: (path: string, data?: object) => request.post(`${api.baseURL}${path}`, { headers, data }),
  };
}

const path = "/me/notification-settings";

test("comment emails start on, and turning them off is saved, read back, and kept per user", async ({ request }) => {
  const ana = await as(request, "ana");
  const ben = await as(request, "ben");
  expect(await (await ana.get(path)).json()).toEqual({ commentEmails: true, updatedAt: null });

  const saved = await ana.put(path, { commentEmails: false });
  expect(saved.status()).toBe(200);
  const body = await saved.json();
  expect(body.commentEmails).toBe(false);
  expect(Date.now() - Date.parse(body.updatedAt)).toBeLessThan(60_000);
  expect(await (await ana.get(path)).json()).toEqual(body);
  // Someone else's settings are untouched and can't be addressed.
  expect(await (await ben.get(path)).json()).toEqual({ commentEmails: true, updatedAt: null });

  // Saving again replaces the value, and only one row exists for the user.
  expect(await (await ana.put(path, { commentEmails: true })).json()).toMatchObject({ commentEmails: true });
  await ana.put(path, { commentEmails: false });
  expect((await database.pool.query(`SELECT count(*)::int AS count FROM public.notification_settings WHERE user_id = 'ana'`)).rows[0].count).toBe(1);
});

test("a missing or malformed choice is refused with a field message, and anonymous callers are refused", async ({ request }) => {
  const ben = await as(request, "ben");
  for (const data of [{}, { commentEmails: null }]) {
    const response = await ben.put(path, data);
    expect(response.status(), JSON.stringify(data)).toBe(400);
    expect(Object.keys((await response.json()).errors), JSON.stringify(data)).toEqual(["commentEmails"]);
  }
  // A wrong type fails request binding before the endpoint runs: refused all the same.
  expect((await ben.put(path, { commentEmails: "no" })).status()).toBe(400);
  expect(await (await ben.get(path)).json()).toEqual({ commentEmails: true, updatedAt: null });
  expect((await request.get(`${api.baseURL}${path}`)).status()).toBe(401);
  expect((await request.put(`${api.baseURL}${path}`, { data: { commentEmails: false } })).status()).toBe(401);
});

test("the project members list says who gets comment emails, and nothing else about them changes", async ({ request }) => {
  const ana = await as(request, "ana");
  const team = await (await ana.post("/teams", { name: "Product" })).json();
  for (const sub of ["ben", "cy"]) {
    await database.pool.query(`INSERT INTO public.team_members (team_id,user_id,role) VALUES ($1,$2,'member')`, [team.id, sub]);
  }
  const project = await (await ana.post("/projects", { name: "Checkout", teamId: team.id })).json();
  expect(project.id).toBeTruthy();
  // Ana turned comment emails off in the first test; Ben never saved; Cy saves them on.
  expect((await (await as(request, "cy")).put(path, { commentEmails: true })).status()).toBe(200);

  for (const sub of ["ana", "ben", "cy"]) {
    const members = await (await (await as(request, sub)).get(`/projects/${project.id}/members`)).json();
    expect(members.map((member: { userId: string; commentEmails: boolean }) => [member.userId, member.commentEmails]), sub)
      .toEqual([["ana", false], ["ben", true], ["cy", true]]);
    expect(members[0]).toMatchObject({ userId: "ana", name: "Ana", email: "ana@example.invalid", isOwner: true, role: "owner" });
  }
});

test("the migration protects the table, and its rollback removes only it", async () => {
  const count = async (sql: string) => (await database.pool.query(sql)).rows[0].count as number;
  const { rows: [security] } = await database.pool.query(
    `SELECT relrowsecurity FROM pg_class WHERE oid = 'public.notification_settings'::regclass`);
  expect(security.relrowsecurity).toBe(true);
  for (const role of ["anon", "authenticated"]) {
    const { rows } = await database.pool.query(
      `SELECT count(*)::int AS count FROM information_schema.role_table_grants WHERE table_name = 'notification_settings' AND grantee = $1`, [role]);
    expect(rows[0].count).toBe(0);
  }
  await expect(database.pool.query(
    `INSERT INTO public.notification_settings (user_id,comment_emails) VALUES ('nobody',false)`)).rejects.toThrow(/foreign key/);

  const history = await count(`SELECT count(*)::int AS count FROM "__EFMigrationsHistory"`);
  await database.pool.query(await readFile("docs/schema/notification-settings-rollback.sql", "utf8"));
  expect(await count(`SELECT count(*)::int AS count FROM pg_tables WHERE tablename = 'notification_settings'`)).toBe(0);
  expect(await count(`SELECT count(*)::int AS count FROM public."user"`)).toBe(3);
  expect(await count(`SELECT count(*)::int AS count FROM "__EFMigrationsHistory"`)).toBe(history - 1);
  await database.pool.query(await readFile("docs/schema/notification-settings.sql", "utf8"));
  expect(await count(`SELECT count(*)::int AS count FROM "__EFMigrationsHistory"`)).toBe(history);
});
