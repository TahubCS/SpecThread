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
let env: Record<string, string>;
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
  env = {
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
    put: (path: string, data?: object) => request.put(url(path), { headers, data }),
  };
}

/**
 * Sends a delivery as GitHub would: the raw JSON body signed with the shared secret, unless
 * `signature` overrides it, under a new delivery ID unless `id` names one.
 */
function deliver(request: APIRequestContext, event: string, payload: object, options: { signature?: string; base?: string; id?: string } = {}) {
  const body = JSON.stringify(payload);
  const signature = options.signature ?? `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
  return request.post(`${options.base ?? api.baseURL}/github/webhooks`, {
    headers: {
      "content-type": "application/json", "x-github-event": event, "x-hub-signature-256": signature,
      "x-github-delivery": options.id ?? crypto.randomUUID(),
    },
    data: body,
  });
}

/** How many requests the API has made to the fake GitHub for paths matching `path`. */
async function gitHubRequests(request: APIRequestContext, path: string) {
  return (await (await request.get(`${gitHub}/__github/requests?${new URLSearchParams({ path })}`)).json()).count as number;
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

test("a check suite delivery refreshes the pull request whose commit it ran on", async ({ request }) => {
  const { path, owner, installationId, repositoryId } = await setUp(request);
  await request.put(`${gitHub}/__github/repositories/${repositoryId}/checks/${head}`, {
    data: { runs: [{ name: "lint", status: "completed", conclusion: "failure", completed_at: "2026-09-05T11:00:00Z" }] },
  });
  const checks = async () => ((await (await owner.get(path)).json()) as { number: number; checks: { name: string; result: string }[] | null }[])
    .find(item => item.number === 9)?.checks?.map(check => `${check.name}:${check.result}`) ?? [];
  expect(await checks()).toEqual([]);
  const suite = { action: "completed", check_suite: { head_sha: head, pull_requests: [{ number: 9 }] }, ...repository(repositoryId, installationId) };
  expect((await deliver(request, "check_suite", suite)).status()).toBe(202);
  await expect.poll(checks, { timeout: 15_000 }).toEqual(["lint:failed"]);
});

test("a release delivery refreshes the requirements that link that release", async ({ request }) => {
  const { owner, path, installationId, repositoryId } = await setUp(request);
  const release = (name: string) => request.put(`${gitHub}/__github/repositories/${repositoryId}/releases`, {
    data: { releases: [{ tag: "v1.0", name, published_at: "2026-09-10T10:00:00Z", sha: merged }] },
  });
  await release("First");
  expect((await owner.post(path, { reference: "v1.0" })).status()).toBe(201);
  const title = async () => ((await (await owner.get(path)).json()) as { tag: string | null; title: string }[])
    .find(item => item.tag === "v1.0")?.title;
  expect(await title()).toBe("First");

  await release("First stable");
  const edited = { action: "edited", release: { tag_name: "v1.0" }, ...repository(repositoryId, installationId) };
  expect((await deliver(request, "release", edited)).status()).toBe(202);
  await expect.poll(title, { timeout: 15_000 }).toBe("First stable");
});

test("a workflow run delivery reads unfinished verification runs of active requirements only", async ({ request }) => {
  const { owner, projectId, requirementId, installationId, repositoryId } = await setUp(request);
  await request.put(`${gitHub}/__github/repositories/${repositoryId}/workflows`, { data: { workflows: [{ file: "specthread-verification.yml" }] } });
  expect((await owner.put(`/projects/${projectId}/verification`, { workflow: "specthread-verification.yml", branch: "main" })).status()).toBe(200);
  const finish = () => request.post(`${gitHub}/__github/repositories/${repositoryId}/runs/latest`,
    { data: { status: "completed", conclusion: "success", updated_at: "2026-11-28T10:05:00Z" } });
  const runs = async (id: string) => ((await (await owner.get(`/requirements/${id}/verification-runs`)).json()) as { status: string; result: string | null }[])
    .map(run => `${run.status}:${run.result}`);
  const workflowRun = { action: "completed", workflow_run: { id: 1 }, ...repository(repositoryId, installationId) };

  expect((await owner.post(`/requirements/${requirementId}/verification-runs`)).status()).toBe(201);
  await finish();
  expect(await runs(requirementId)).toEqual(["requested:null"]);
  expect((await deliver(request, "workflow_run", workflowRun)).status()).toBe(202);
  await expect.poll(() => runs(requirementId), { timeout: 15_000 }).toEqual(["completed:passed"]);

  // A requirement archived while its run is unfinished keeps the run as it was.
  const other = await (await owner.post(`/projects/${projectId}/requirements`, { title: "Card pays", acceptanceCriteria: ["Done"] })).json();
  expect((await owner.post(`/requirements/${other.id}/verification-runs`)).status()).toBe(201);
  expect((await owner.post(`/requirements/${other.id}/archive`)).status()).toBe(200);
  await finish();
  expect((await deliver(request, "workflow_run", workflowRun)).status()).toBe(202);
  await new Promise(resolve => setTimeout(resolve, 1500));
  expect(await runs(other.id)).toEqual(["requested:null"]);
});

test("a delivery over 1 MB is refused, whether or not it says its length", async ({ request }) => {
  const { state, setItems, installationId, repositoryId } = await setUp(request);
  await setItems("merged", "closed");
  const payload = { action: "closed", pull_request: { number: 9, body: "x".repeat(1024 * 1024) }, ...repository(repositoryId, installationId) };
  const body = Buffer.from(JSON.stringify(payload));
  const headers = {
    "content-type": "application/json", "x-github-event": "pull_request", "x-github-delivery": crypto.randomUUID(),
    "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`,
  };
  // With a Content-Length header.
  expect((await request.post(`${api.baseURL}/github/webhooks`, { headers, data: body })).status()).toBe(413);
  // Without one: the body is streamed in chunks and refused once it passes the limit.
  const chunked = await fetch(`${api.baseURL}/github/webhooks`, {
    method: "POST", headers: { ...headers, "x-github-delivery": crypto.randomUUID() },
    body: new ReadableStream({ start(controller) { controller.enqueue(body); controller.close(); } }), duplex: "half",
  } as RequestInit & { duplex: "half" });
  expect(chunked.status).toBe(413);
  await new Promise(resolve => setTimeout(resolve, 1500));
  expect(await state()).toEqual({ 4: "open", 9: "open" });
});

test("the same delivery sent twice is processed once", async ({ request }) => {
  const { state, setItems, installationId, repositoryId } = await setUp(request);
  await setItems("merged", "closed");
  const payload = { action: "closed", pull_request: { number: 9 }, ...repository(repositoryId, installationId) };
  const id = crypto.randomUUID();
  const reads = `^/repositories/${repositoryId}/pulls/9$`;
  expect((await deliver(request, "pull_request", payload, { id })).status()).toBe(202);
  await expect.poll(state, { timeout: 15_000 }).toEqual({ 4: "closed", 9: "merged" });
  const afterFirst = await gitHubRequests(request, reads);

  // GitHub sends a redelivery under the same ID: acknowledged, and not read from GitHub again.
  expect((await deliver(request, "pull_request", payload, { id })).status()).toBe(202);
  await new Promise(resolve => setTimeout(resolve, 1500));
  expect(await gitHubRequests(request, reads)).toBe(afterFirst);

  // A different delivery about the same pull request is processed as usual.
  expect((await deliver(request, "pull_request", payload)).status()).toBe(202);
  await expect.poll(() => gitHubRequests(request, reads), { timeout: 15_000 }).toBeGreaterThan(afterFirst);
});

test("at startup, failed deliveries of the last three days are asked for again, once each (ADR-093)", async ({ request }) => {
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  // Enough successful deliveries that GitHub lists the rest on a second page.
  const delivered = Array.from({ length: 120 }, (_, index) => ({ id: 1000 + index, guid: `ok-${index}`, delivered_at: ago(600 + index), status_code: 202 }));
  await request.put(`${gitHub}/__github/hook/deliveries`, { data: { deliveries: [
    { id: 101, guid: "timed-out", delivered_at: ago(60), status_code: 0 },
    { id: 102, guid: "recovered", delivered_at: ago(120), status_code: 502 },
    { id: 103, guid: "recovered", delivered_at: ago(60), status_code: 202 },
    { id: 104, guid: "refused", delivered_at: ago(60), status_code: 401 },
    { id: 105, guid: "too-old", delivered_at: ago(4 * 24 * 60), status_code: 500 },
    { id: 106, guid: "failed-twice", delivered_at: ago(120), status_code: 504 },
    { id: 107, guid: "failed-twice", delivered_at: ago(30), status_code: 500 },
    { id: 108, guid: "on-second-page", delivered_at: ago(30 * 60), status_code: 0 },
    ...delivered,
  ] } });
  const redelivered = async () => ((await (await request.get(`${gitHub}/__github/hook/redeliveries`)).json()).ids as number[]).sort((a, b) => a - b);
  expect(await redelivered()).toEqual([]);

  // The newest attempt of each delivery that never succeeded, got no answer or a server error, and is
  // under three days old is asked for once. A refused one (401), or one that later succeeded, isn't.
  const sweeping = await startApi(5146, { ...env, GitHub__WebhookSecret: secret });
  try {
    await expect.poll(redelivered, { timeout: 15_000 }).toEqual([101, 107, 108]);
  } finally {
    sweeping.stop();
  }
});
