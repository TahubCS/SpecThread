import { expect, test } from "@playwright/test";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { errorSummary } from "../../app/web/src/lib/error-summary";

// Failure logs name an error's kind, and its message only when it is this app's own status error
// (AGENTS.md: logs never carry sensitive payloads; docs/OBSERVABILITY.md "Never recorded").

test("a failure log keeps this app's API status and drops every other message, cause, and stack", () => {
  expect(errorSummary(new Error("Create project returned 500."))).toBe("Error: Create project returned 500.");
  expect(errorSummary(new Error("GET /projects/:id/export returned 502."))).toBe("Error: GET /projects/:id/export returned 502.");
  // A JSON parse error quotes the response body; only its kind is kept.
  let parse: unknown;
  try { JSON.parse('{"email":"robert@example.invalid", "name": '); } catch (error) { parse = error; }
  expect(errorSummary(parse)).toBe("SyntaxError");
  // A network failure's cause names the host and address.
  const network = new TypeError("fetch failed", { cause: new Error("connect ECONNREFUSED 10.0.0.5:443") });
  expect(errorSummary(network)).toBe("TypeError");
  const timeout = new Error("The operation was aborted due to timeout");
  timeout.name = "TimeoutError";
  expect(errorSummary(timeout)).toBe("TimeoutError");
  // Anything that only looks like a status message, or isn't an Error, says nothing more.
  expect(errorSummary(new Error('Create project returned 500. {"token":"abc"}'))).toBe("Error");
  expect(errorSummary(new Error("Connect repository returned no repository."))).toBe("Error");
  expect(errorSummary("a string")).toBe("unknown error");
  expect(errorSummary(null)).toBe("unknown error");
});

test("no web code logs a raw error object", async () => {
  const root = path.join(process.cwd(), "app/web/src");
  async function files(directory: string): Promise<string[]> {
    const entries = await readdir(directory, { withFileTypes: true });
    const nested = await Promise.all(entries.map(entry => {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) return files(full);
      return Promise.resolve(/\.(ts|tsx)$/.test(entry.name) ? [full] : []);
    }));
    return nested.flat();
  }
  const offenders: string[] = [];
  for (const file of await files(root)) {
    const lines = (await readFile(file, "utf8")).split("\n");
    lines.forEach((line, index) => {
      if (/console\.\w+\([^;]*,\s*(error|err|e|cause)\s*\)/.test(line)) offenders.push(`${path.relative(root, file)}:${index + 1}`);
    });
  }
  expect(offenders, "log errorSummary(error) instead").toEqual([]);
});
