import { expect, test, type APIRequestContext } from "@playwright/test";
import { createHmac, generateKeyPairSync } from "node:crypto";
import type { Server } from "node:http";
import { startTestDatabase } from "../../scripts/test-database.mjs";
import { startFakeGitHub } from "../../scripts/test-github.mjs";
import { startApi } from "../support/api-process";

// GitHub webhooks (ADR-086, US-53): signed deliveries refresh linked evidence and verification
// runs without a manual refresh. Called directly against a disposable database and a local
// stand-in for GitHub.
const issuer = "http://127.0.0.1:5101";
const gitHub = "http://127.0.0.1:5144";
const secret = "test-webhook-secret";
const key = generateKeyPairSync("rsa", { modulusLength: 2048 });
let database: Awaited<ReturnType<typeof startTestDatabase>>;
let api: Awaited<ReturnType<typeof startApi>>;
let unconfigured: Awaited<ReturnType<typeof startApi>>;
let fake: Server;
let nextId = 9000;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  database = await startTestDatabase();
  await database.pool.query(`INSERT INTO public."user" (id,name,email,"emailVerified","createdAt","updatedAt") VALUES
    ('owner','Owner','owner@example.invalid',true,now(),now())`);
  await database.pool.query(`INSERT INTO public.user_onboarding (user_id,completed_at) SELECT id,now() FROM public."user"`);
  const url = new URL(database.connectionString);
  fake = await startFakeGitHub({ port: 5144, appId: "889", publicKey: key.publicKey });
  const env = {
    ConnectionStrings__Database: `Host=${url.hostname};Port=${url.port};Database=postgres;Username=${url.username};Password=${url.password}`,
    Auth__Issuer: issuer, GitHub__ApiBaseUrl: gitHub, GitHub__AppId: "889",
    GitHub__PrivateKey: String(key.privateKey.export({ type: "pkcs1", format: "pem" })),
  };
  [api, unconfigured] = await Promise.all([startApi(5143, { ...env, GitHub__WebhookSecret: secret }), startApi(5145, env)]);
});
test.afterAll(async () => {
  api?.stop();
  unconfigured?.stop();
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

/** Sends a delivery as GitHub would: the raw JSON body signed with the shared secret, unless `signature` overrides it. */
function deliver(request: APIRequestContext, event: string, payload: object, options: { signature?: string; base?: string } = {}) {
  const body = JSON.stringify(payload);
  const signature = options.signature ?? `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
  return request.post(`${options.base ?? api.baseURL}/github/webhooks`, {
    headers: { "content-type": "application/json", "x-github-event": event, "x-hub-signature-256": signature, "x-github-delivery": crypto.randomUUID() },
    data: body,
  });
}

const sha = (start: string) => start.padEnd(40, "0");
const [head, merged] = [sha("abc1234"), sha("5ca1ab1e")];

/** A project with one requirement linking issue #4 and pull request #9 of a connected repository. */
async function setUp(request: APIRequestContext) {
  const owner = await as(request, "owner");
  const team = await (await owner.post("/teams", { name: `Hook team ${nextId}` })).json();
  const project = await (await owner.post("/projects", { name: "Shop", teamId: team.id })).json();
  const [installationId, repositoryId] = [nextId++, nextId++];
  await request.put(`${gitHub}/__github/users/seed-${installationId}`, { data: { installations: [{ id: installationId, repositories: [{ id: repositoryId, owner: "acme", name: "web" }] }] } });
  const items = (pullState: "open" | "merged", issueState: "open" | "closed") => [
    { number: 4, title: "Guests cannot pay", state: issueState, user: "ada", created_at: "2026-09-01T10:00:00Z", updated_at: "2026-09-02T10:00:00Z",
      ...(issueState === "closed" ? { closed_at: "2026-09-06T10:00:00Z" } : {}) },
    { number: 9, pull: true, title: "Add guest checkout", user: "grace", created_at: "2026-09-05T10:00:00Z", updated_at: "2026-09-06T10:00:00Z",
      commits: [{ sha: head, message: "Add guest path", date: "2026-09-05T09:00:00Z" }],
      ...(pullState === "merged" ? { state: "closed", merged: true, merge_sha: merged, closed_at: "2026-09-06T10:00:00Z" } : { state: "open" }) },
  ];
  await request.put(`${gitHub}/__github/repositories/${repositoryId}/items`, { data: { items: items("open", "open") } });
  await database.pool.query(`INSERT INTO public.project_repositories (project_id,installation_id,repository_id,owner,name,is_private,connected_by)
    VALUES ($1,$2,$3,'acme','web',false,'owner')`, [project.id, installationId, repositoryId]);
  const requirement = await (await owner.post(`/projects/${project.id}/requirements`, { title: "Guest pays", acceptanceCriteria: ["Done"] })).json();
  const path = `/requirements/${requirement.id}/evidence`;
  for (const reference of ["4", "9"]) expect((await owner.post(path, { reference })).status(), reference).toBe(201);
  const state = async () => Object.fromEntries(((await (await owner.get(path)).json()) as { number: number; state: string; checks: unknown[] | null }[])
    .map(item => [item.number, item.state]));
  const setItems = (pullState: "open" | "merged", issueState: "open" | "closed") =>
    request.put(`${gitHub}/__github/repositories/${repositoryId}/items`, { data: { items: items(pullState, issueState) } });
  return { owner, path, state, setItems, installationId, repositoryId, projectId: project.id as string, requirementId: requirement.id as string };
}

const repository = (repositoryId: number, installationId: number) => ({ repository: { id: repositoryId }, installation: { id: installationId } });

test("a signed pull request or issue delivery refreshes the requirements that link it, without a manual refresh", async ({ request }) => {
  const { state, setItems, installationId, repositoryId } = await setUp(request);
  expect(await state()).toEqual({ 4: "open", 9: "open" });

  // GitHub merges #9 and closes #4; until a delivery arrives SpecThread still shows what it last read.
  await setItems("merged", "closed");
  expect(await state()).toEqual({ 4: "open", 9: "open" });
  const pull = await deliver(request, "pull_request", { action: "closed", pull_request: { number: 9, body: "Closes #4" }, ...repository(repositoryId, installationId) });
  expect(pull.status()).toBe(202);
  // The pull request is refreshed, and the issue it closes is refreshed with the same requirement.
  await expect.poll(state, { timeout: 15_000 }).toEqual({ 4: "closed", 9: "merged" });
});

test("a new pull request that closes a linked issue is suggested, never linked, without a manual scan", async ({ request }) => {
  const { owner, path, installationId, repositoryId } = await setUp(request);
  // #12 is new on GitHub and says it fixes #4, which the requirement links.
  await request.put(`${gitHub}/__github/repositories/${repositoryId}/items`, { data: { items: [
    { number: 4, title: "Guests cannot pay", state: "open", user: "ada", created_at: "2026-09-01T10:00:00Z", updated_at: "2026-09-02T10:00:00Z" },
    { number: 9, pull: true, title: "Add guest checkout", state: "open", user: "grace", created_at: "2026-09-05T10:00:00Z", updated_at: "2026-09-06T10:00:00Z",
      commits: [{ sha: head, message: "Add guest path", date: "2026-09-05T09:00:00Z" }] },
    { number: 12, pull: true, title: "Handle declined cards", state: "open", user: "linus", body: "Fixes #4", created_at: "2026-09-07T10:00:00Z",
      updated_at: "2026-09-07T10:00:00Z", commits: [{ sha: sha("c0ffee1"), message: "Retry", date: "2026-09-07T09:00:00Z" }] },
  ] } });
  const suggested = async () => ((await (await owner.get(`${path}/suggestions`)).json()) as { id: string; number: number }[]).map(item => item.number);
  const linked = async () => ((await (await owner.get(path)).json()) as { number: number }[]).map(item => item.number).sort((a, b) => a - b);
  expect(await suggested()).toEqual([]);

  const pull = { action: "opened", pull_request: { number: 12, body: "Fixes #4" }, ...repository(repositoryId, installationId) };
  expect((await deliver(request, "pull_request", pull)).status()).toBe(202);
  await expect.poll(suggested, { timeout: 15_000 }).toEqual([12]);
  // A person still decides: nothing is linked on its own.
  expect(await linked()).toEqual([4, 9]);

  // Once rejected, another delivery doesn't suggest it again.
  const [suggestion] = (await (await owner.get(`${path}/suggestions`)).json()) as { id: string }[];
  expect((await owner.post(`${path}/suggestions/${suggestion.id}/reject`)).status()).toBe(204);
  expect((await deliver(request, "pull_request", { ...pull, action: "edited" })).status()).toBe(202);
  await new Promise(resolve => setTimeout(resolve, 1500));
  expect(await suggested()).toEqual([]);
  expect(await linked()).toEqual([4, 9]);
});

test("a check delivery refreshes the pull request whose commit it ran on", async ({ request }) => {
  const { path, owner, installationId, repositoryId } = await setUp(request);
  await request.put(`${gitHub}/__github/repositories/${repositoryId}/checks/${head}`, {
    data: { runs: [{ name: "build", status: "completed", conclusion: "success", html_url: "https://github.com/acme/web/actions/runs/7", completed_at: "2026-09-05T11:00:00Z" }] },
  });
  const checks = async () => ((await (await owner.get(path)).json()) as { number: number; checks: { name: string; result: string }[] | null }[])
    .find(item => item.number === 9)?.checks?.map(check => `${check.name}:${check.result}`) ?? [];
  expect(await checks()).toEqual([]);
  expect((await deliver(request, "check_run", { action: "completed", check_run: { head_sha: head, pull_requests: [] }, ...repository(repositoryId, installationId) })).status()).toBe(202);
  await expect.poll(checks, { timeout: 15_000 }).toEqual(["build:passed"]);
});

test("deliveries without a valid signature change nothing, and a server without the secret refuses them all", async ({ request }) => {
  const { state, setItems, installationId, repositoryId } = await setUp(request);
  await setItems("merged", "closed");
  const payload = { action: "closed", pull_request: { number: 9 }, ...repository(repositoryId, installationId) };
  for (const signature of ["", "sha256=", `sha256=${"0".repeat(64)}`, `sha1=${"0".repeat(40)}`, "sha256=not-hex"]) {
    const refused = await deliver(request, "pull_request", payload, { signature });
    expect(refused.status(), signature).toBe(401);
  }
  // Signed with another secret.
  const forged = `sha256=${createHmac("sha256", "someone-else").update(JSON.stringify(payload)).digest("hex")}`;
  expect((await deliver(request, "pull_request", payload, { signature: forged })).status()).toBe(401);
  expect((await deliver(request, "pull_request", payload, { base: unconfigured.baseURL })).status()).toBe(503);
  await new Promise(resolve => setTimeout(resolve, 1500));
  expect(await state()).toEqual({ 4: "open", 9: "open" });
});

test("deliveries for unlinked items, other repositories, other installations, or other events are acknowledged and ignored", async ({ request }) => {
  const { state, setItems, installationId, repositoryId } = await setUp(request);
  await setItems("merged", "closed");
  const ignored = [
    deliver(request, "ping", { zen: "Keep it logically awesome.", hook_id: 1 }),
    deliver(request, "push", { ref: "refs/heads/main", ...repository(repositoryId, installationId) }),
    deliver(request, "pull_request", { action: "closed", pull_request: { number: 99 }, ...repository(repositoryId, installationId) }),
    deliver(request, "pull_request", { action: "closed", pull_request: { number: 9 }, ...repository(repositoryId + 1000, installationId) }),
    deliver(request, "pull_request", { action: "closed", pull_request: { number: 9 }, ...repository(repositoryId, installationId + 1000) }),
    deliver(request, "issues", { action: "closed", issue: { number: "4" }, ...repository(repositoryId, installationId) }),
  ];
  for (const response of await Promise.all(ignored)) expect(response.status()).toBe(202);
  await new Promise(resolve => setTimeout(resolve, 1500));
  expect(await state()).toEqual({ 4: "open", 9: "open" });
  const broken = await request.post(`${api.baseURL}/github/webhooks`, {
    headers: { "content-type": "application/json", "x-github-event": "issues", "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update("{nope").digest("hex")}` },
    // A Buffer, because Playwright re-encodes a string that isn't valid JSON, which would break the signature.
    data: Buffer.from("{nope"),
  });
  expect(broken.status()).toBe(400);
});

test("an archived requirement or project isn't refreshed by a delivery", async ({ request }) => {
  const { owner, state, setItems, installationId, repositoryId, requirementId } = await setUp(request);
  expect((await owner.post(`/requirements/${requirementId}/archive`)).status()).toBe(200);
  await setItems("merged", "closed");
  expect((await deliver(request, "pull_request", { action: "closed", pull_request: { number: 9 }, ...repository(repositoryId, installationId) })).status()).toBe(202);
  await new Promise(resolve => setTimeout(resolve, 1500));
  expect(await state()).toEqual({ 4: "open", 9: "open" });
});
