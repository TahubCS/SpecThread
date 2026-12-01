import { expect, test, type APIRequestContext } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { startTestDatabase } from "../../scripts/test-database.mjs";
import { startApi } from "../support/api-process";

// A user's own preferences (US-37, ADR-075), called directly against a disposable PostgreSQL database.
const issuer = "http://127.0.0.1:5101";
let database: Awaited<ReturnType<typeof startTestDatabase>>;
let api: Awaited<ReturnType<typeof startApi>>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  database = await startTestDatabase();
  await database.pool.query(`INSERT INTO public."user" (id,name,email,"emailVerified","createdAt","updatedAt") VALUES
    ('ana','Ana','ana@example.invalid',true,now(),now()),
    ('ben','Ben','ben@example.invalid',true,now(),now())`);
  await database.pool.query(`INSERT INTO public.user_onboarding (user_id,completed_at) SELECT id,now() FROM public."user"`);
  const url = new URL(database.connectionString);
  api = await startApi(5141, {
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

const defaults = { reduceMotion: "system", textSize: "default", underlineLinks: false, theme: "light", timeZone: "UTC", startPage: "dashboard", startTeamId: null, showArchivedRequirements: false, updatedAt: null };

test("preferences start at the defaults and are saved, read back, and kept per user", async ({ request }) => {
  const ana = await as(request, "ana");
  const ben = await as(request, "ben");
  expect(await (await ana.get("/me/preferences")).json()).toEqual(defaults);

  const saved = await ana.put("/me/preferences", { timeZone: "America/New_York", startPage: "projects", startTeamId: null, showArchivedRequirements: true });
  expect(saved.status()).toBe(200);
  const body = await saved.json();
  expect(body).toMatchObject({ timeZone: "America/New_York", startPage: "projects", startTeamId: null, showArchivedRequirements: true });
  expect(Date.now() - Date.parse(body.updatedAt)).toBeLessThan(60_000);
  expect(await (await ana.get("/me/preferences")).json()).toEqual(body);
  // Someone else's preferences are untouched and can't be addressed.
  expect(await (await ben.get("/me/preferences")).json()).toEqual(defaults);

  // Saving again replaces every value, and only one row exists for the user.
  await ana.put("/me/preferences", { timeZone: "UTC", startPage: "dashboard", startTeamId: null, showArchivedRequirements: false });
  expect(await (await ana.get("/me/preferences")).json()).toMatchObject({ timeZone: "UTC", startPage: "dashboard", showArchivedRequirements: false });
  expect((await database.pool.query(`SELECT count(*)::int AS count FROM public.user_preferences WHERE user_id = 'ana'`)).rows[0].count).toBe(1);
});

test("unknown time zones, start pages, and missing values are refused with field messages", async ({ request }) => {
  const ben = await as(request, "ben");
  const valid = { timeZone: "Europe/London", startPage: "dashboard", startTeamId: null, showArchivedRequirements: false };
  const cases: [object, string][] = [
    [{ timeZone: "Mars/Olympus_Mons" }, "timeZone"],
    [{ timeZone: "" }, "timeZone"],
    [{ timeZone: "../../etc/passwd" }, "timeZone"],
    [{ timeZone: "Eastern Standard Time" }, "timeZone"],
    [{ timeZone: "A".repeat(65) }, "timeZone"],
    [{ startPage: "settings" }, "startPage"],
    [{ startPage: "team", startTeamId: null }, "startTeamId"],
    [{ startPage: "projects", startTeamId: "00000000-0000-0000-0000-000000000001" }, "startTeamId"],
    [{ showArchivedRequirements: null }, "showArchivedRequirements"],
  ];
  for (const [change, field] of cases) {
    const response = await ben.put("/me/preferences", { ...valid, ...change });
    expect(response.status(), JSON.stringify(change)).toBe(400);
    expect(Object.keys((await response.json()).errors), JSON.stringify(change)).toEqual([field]);
  }
  expect(await (await ben.get("/me/preferences")).json()).toEqual(defaults);
  // Anonymous callers are refused before the database is touched.
  expect((await request.get(`${api.baseURL}/me/preferences`)).status()).toBe(401);
  expect((await request.put(`${api.baseURL}/me/preferences`, { data: valid })).status()).toBe(401);
});

test("a team start page must be the caller's team, and leaving the team falls back to the dashboard", async ({ request }) => {
  const ana = await as(request, "ana");
  const ben = await as(request, "ben");
  const team = await (await ana.post("/teams", { name: "Product" })).json();
  const theirs = await (await ben.post("/teams", { name: "Agency" })).json();

  const foreign = await ana.put("/me/preferences", { timeZone: "UTC", startPage: "team", startTeamId: theirs.id, showArchivedRequirements: false });
  expect(foreign.status()).toBe(400);
  expect((await foreign.json()).errors).toHaveProperty("startTeamId");

  const saved = await ana.put("/me/preferences", { timeZone: "Asia/Tokyo", startPage: "team", startTeamId: team.id, showArchivedRequirements: false });
  expect(saved.status()).toBe(200);
  expect(await (await ana.get("/me/preferences")).json()).toMatchObject({ startPage: "team", startTeamId: team.id });

  // Fixture-only removal: in the product the Owner transfers ownership before leaving.
  await database.pool.query(`UPDATE public.teams SET owner_user_id = 'ben' WHERE id = $1`, [team.id]);
  await database.pool.query(`INSERT INTO public.team_members (team_id,user_id) VALUES ($1,'ben') ON CONFLICT DO NOTHING`, [team.id]);
  await database.pool.query(`DELETE FROM public.team_members WHERE team_id = $1 AND user_id = 'ana'`, [team.id]);
  expect(await (await ana.get("/me/preferences")).json()).toMatchObject({ timeZone: "Asia/Tokyo", startPage: "dashboard", startTeamId: null });
});

test("the time zone list is the server's own, UTC first, and every listed zone can be saved", async ({ request }) => {
  const ben = await as(request, "ben");
  const response = await ben.get("/time-zones");
  expect(response.status()).toBe(200);
  const zones: string[] = await response.json();
  expect(zones[0]).toBe("UTC");
  expect(zones).toEqual(expect.arrayContaining(["America/New_York", "Europe/London", "Asia/Kolkata"]));
  expect(new Set(zones).size).toBe(zones.length);
  expect(zones.every(zone => /^[A-Za-z][A-Za-z0-9_+\-]*(\/[A-Za-z0-9_+\-]+){0,2}$/.test(zone))).toBe(true);
  for (const zone of [zones[1], zones[Math.floor(zones.length / 2)], zones.at(-1)!]) {
    const saved = await ben.put("/me/preferences", { timeZone: zone, startPage: "dashboard", startTeamId: null, showArchivedRequirements: false });
    expect(saved.status(), zone).toBe(200);
  }
  await ben.put("/me/preferences", { timeZone: "UTC", startPage: "dashboard", startTeamId: null, showArchivedRequirements: false });
  expect((await request.get(`${api.baseURL}/time-zones`)).status()).toBe(401);
});

test("the theme is account-scoped and older preference saves preserve it", async ({ request }) => {
  const ana = await as(request, "ana");
  const ben = await as(request, "ben");
  const previous = await (await ana.get("/me/preferences")).json();
  expect((await ana.put("/me/preferences", { ...previous, theme: "sepia" })).status()).toBe(400);
  expect((await ana.put("/me/preferences", { ...previous, theme: "dark" })).status()).toBe(200);
  const { timeZone, startPage, startTeamId, showArchivedRequirements } = previous;
  expect((await ana.put("/me/preferences", { timeZone, startPage, startTeamId, showArchivedRequirements })).status()).toBe(200);
  expect(await (await ana.get("/me/preferences")).json()).toMatchObject({ theme: "dark" });
  expect(await (await ben.get("/me/preferences")).json()).toMatchObject({ theme: "light" });
});

test("accessibility writes only the caller's display settings and rejects invalid values", async ({ request }) => {
  const ana = await as(request, "ana");
  const ben = await as(request, "ben");
  const previous = await (await ana.get("/me/preferences")).json();
  const other = await (await ben.get("/me/preferences")).json();
  const settings = { reduceMotion: "always", textSize: "larger", underlineLinks: true };
  expect((await ana.put("/me/preferences/accessibility", { ...settings, textSize: "huge" })).status()).toBe(400);
  expect((await ana.put("/me/preferences/accessibility", settings)).status()).toBe(204);
  expect(await (await ana.get("/me/preferences")).json()).toEqual({ ...previous, ...settings, updatedAt: expect.any(String) });
  expect(await (await ben.get("/me/preferences")).json()).toEqual(other);
});

test("the migration protects and constrains the table, and its rollback removes only it", async () => {
  const count = async (sql: string) => (await database.pool.query(sql)).rows[0].count as number;
  const { rows: [security] } = await database.pool.query(
    `SELECT relrowsecurity FROM pg_class WHERE oid = 'public.user_preferences'::regclass`);
  expect(security.relrowsecurity).toBe(true);
  for (const role of ["anon", "authenticated"]) {
    const { rows } = await database.pool.query(
      `SELECT count(*)::int AS count FROM information_schema.role_table_grants WHERE table_name = 'user_preferences' AND grantee = $1`, [role]);
    expect(rows[0].count).toBe(0);
  }
  await expect(database.pool.query(
    `INSERT INTO public.user_preferences (user_id,start_page) VALUES ('ben','team')`)).rejects.toThrow(/ck_user_preferences_start_page/);
  await expect(database.pool.query(
    `INSERT INTO public.user_preferences (user_id,time_zone) VALUES ('ben','')`)).rejects.toThrow(/ck_user_preferences_time_zone/);

  const history = await count(`SELECT count(*)::int AS count FROM "__EFMigrationsHistory"`);
  await database.pool.query(await readFile("docs/schema/user-preferences-rollback.sql", "utf8"));
  expect(await count(`SELECT count(*)::int AS count FROM pg_tables WHERE tablename = 'user_preferences'`)).toBe(0);
  expect(await count(`SELECT count(*)::int AS count FROM public."user"`)).toBe(2);
  expect(await count(`SELECT count(*)::int AS count FROM "__EFMigrationsHistory"`)).toBe(history - 1);
  await database.pool.query(await readFile("docs/schema/user-preferences.sql", "utf8"));
  expect(await count(`SELECT count(*)::int AS count FROM "__EFMigrationsHistory"`)).toBe(history);
});
