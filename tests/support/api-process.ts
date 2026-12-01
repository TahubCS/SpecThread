import { spawn } from "node:child_process";

// Starts the Release API build on a dedicated port with the given environment.
// Build it first (Playwright globalSetup runs scripts/build-api.mjs).
export async function startApi(port: number, env: Record<string, string>) {
  const baseURL = `http://127.0.0.1:${port}`;
  const child = spawn("dotnet", [
    "app/api/bin/Release/net10.0/SpecThread.Api.dll", "--urls", baseURL, "--environment", "Development",
  ], {
    // Blank by default, so a developer's own user-secrets never reach a test API.
    env: {
      ...process.env, ConnectionStrings__Database: "", Auth__Issuer: "",
      GitHub__AppId: "", GitHub__PrivateKey: "", GitHub__AppSlug: "", GitHub__WebhookSecret: "",
      OTEL_EXPORTER_OTLP_ENDPOINT: "", OTEL_EXPORTER_OTLP_HEADERS: "",
      // Tests write quickly as one user; the limits themselves are tested with low values (ADR-097).
      RateLimits__WritesPerMinute: "100000", RateLimits__CommentsPerMinute: "100000", ...env,
    },
    stdio: "ignore",
  });
  const stop = () => { child.kill(); };
  try {
    for (let attempt = 0; ; attempt++) {
      // On Linux an unhandled startup exception aborts the process, which sets signalCode, not exitCode.
      if (child.exitCode !== null || child.signalCode !== null) throw new Error(`API exited with ${child.exitCode ?? child.signalCode}`);
      try {
        if ((await fetch(`${baseURL}/health`)).ok) break;
      } catch (error) {
        if (attempt === 119) throw error;
      }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  } catch (error) {
    stop();
    throw error;
  }
  return { baseURL, stop };
}
