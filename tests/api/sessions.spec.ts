import { expect, test } from "@playwright/test";
import { describeDevice, isSessionNotFresh, SIGN_IN_AGAIN_PATH, toSessionRows } from "../../app/web/src/lib/sessions";

// US-41 (ADR-072): what the Sessions page shows, without a browser.

test("devices are named by browser and operating system, and unknown agents say so", () => {
  const cases: [string | null, string][] = [
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Chrome on Windows"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0", "Edge on Windows"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15", "Safari on macOS"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 14.7; rv:133.0) Gecko/20100101 Firefox/133.0", "Firefox on macOS"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", "Safari on iOS"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1", "Chrome on iOS"],
    ["Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", "Chrome on Android"],
    ["Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36", "Samsung Internet on Android"],
    ["Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/115.0.0.0", "Opera on Linux"],
    ["Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Chrome on ChromeOS"],
    ["Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/153.0.0.0 Safari/537.36", "Chrome on Linux"],
    ["curl/8.5.0", "Unknown device"],
    ["Mozilla/5.0 (Windows NT 10.0) SomethingNew/1.0", "Unknown browser on Windows"],
    [null, "Unknown device"],
  ];
  for (const [agent, expected] of cases) expect(describeDevice(agent), agent ?? "null").toBe(expected);
});

test("rows put this device first, then the most recently active, and carry no token", () => {
  const rows = toSessionRows([
    { id: "a", token: "token-a", userAgent: null, createdAt: new Date("2026-11-01T10:00:00Z"), updatedAt: new Date("2026-11-20T10:00:00Z") },
    { id: "b", token: "token-b", userAgent: "Firefox/133.0 (Windows NT 10.0)", createdAt: "2026-11-02T10:00:00Z", updatedAt: "2026-11-28T10:00:00Z" },
    { id: "c", token: "token-c", userAgent: null, createdAt: "2026-11-03T10:00:00Z", updatedAt: "2026-11-25T10:00:00Z" },
  ], "token-a");
  expect(rows.map(row => [row.id, row.current])).toEqual([["a", true], ["b", false], ["c", false]]);
  expect(rows[1]).toEqual({ id: "b", device: "Firefox on Windows", signedInAt: "2026-11-02T10:00:00.000Z", lastActiveAt: "2026-11-28T10:00:00.000Z", current: false });
  expect(JSON.stringify(rows)).not.toContain("token-");
  expect(toSessionRows([], "token-a")).toEqual([]);
});

test("only Better Auth's not-fresh refusal asks to sign in again", () => {
  expect(isSessionNotFresh({ status: "FORBIDDEN", statusCode: 403, body: { code: "SESSION_NOT_FRESH", message: "Session is not fresh" } })).toBe(true);
  expect(isSessionNotFresh({ statusCode: 403, body: { code: "FORBIDDEN" } })).toBe(false);
  expect(isSessionNotFresh({ statusCode: 401 })).toBe(false);
  expect(isSessionNotFresh(new Error("SESSION_NOT_FRESH"))).toBe(false);
  expect(isSessionNotFresh(null)).toBe(false);
  expect(SIGN_IN_AGAIN_PATH).toBe("/login?next=%2Fsettings%2Fsessions");
});
