import { defineConfig, devices } from "@playwright/test";
import { randomBytes } from "node:crypto";

declare const process: {
  env: Record<string, string | undefined>;
};

const baseURL = "http://127.0.0.1:3100";
const testAuthSecret = process.env.SPECTHREAD_TEST_AUTH_SECRET ?? randomBytes(32).toString("hex");
process.env.SPECTHREAD_TEST_AUTH_SECRET = testAuthSecret;

export default defineConfig({
  globalTeardown: "./scripts/stop-test-web-database.mjs",
  testDir: "./tests",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      testMatch: "e2e/**/*.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "api",
      testMatch: "api/**/*.spec.ts",
      use: { baseURL: "http://127.0.0.1:5100" },
    },
    {
      name: "schema",
      testMatch: "schema/**/*.spec.ts",
      timeout: 60_000,
    },
  ],
  webServer: [
    {
      command:
        "node scripts/start-test-web.mjs",
      url: baseURL,
      reuseExistingServer: false,
      timeout: 240_000,
      env: {
        BETTER_AUTH_SECRET: testAuthSecret,
        BETTER_AUTH_URL: baseURL,
        DATABASE_URL: "postgres://placeholder:placeholder@127.0.0.1:1/offline",
        BETTER_AUTH_DATABASE_URL: "",
        DATABASE_CA_CERT: "",
        BETTER_AUTH_API_KEY: "",
        // Dummy values enable the GitHub provider, so a stored GitHub token can be read back.
        // Nothing is sent to GitHub: tests stub the sign-in redirect and use scripts/test-github.mjs.
        GITHUB_CLIENT_ID: "test-github-client-id",
        GITHUB_CLIENT_SECRET: "test-github-client-secret",
        // Dummy values enable Google too, so the sign-in pages offer both providers. Nothing is sent to Google.
        GOOGLE_CLIENT_ID: "test-google-client-id",
        GOOGLE_CLIENT_SECRET: "test-google-client-secret",
        EMAIL_DELIVERY: "log",
      },
    },
    {
      // Test-only JWKS issuer for API token validation tests.
      command: "node scripts/start-test-jwks.mjs",
      url: "http://127.0.0.1:5101/api/auth/jwks",
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command:
        "dotnet app/api/bin/Release/net10.0/SpecThread.Api.dll --urls http://127.0.0.1:5100 --environment Development",
      url: "http://127.0.0.1:5100/health",
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        ConnectionStrings__Database: "", Auth__Issuer: "http://127.0.0.1:5101",
        // Telemetry off, even when a developer's shell or user-secrets point it at a local viewer.
        OTEL_EXPORTER_OTLP_ENDPOINT: "", OTEL_EXPORTER_OTLP_HEADERS: "",
        // Tests write quickly as one user; tests/schema/rate-limits.spec.ts checks the limits (ADR-097).
        RateLimits__WritesPerMinute: "100000", RateLimits__CommentsPerMinute: "100000",
      },
    },
  ],
});
