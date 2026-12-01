// Run after dotnet ef migrations add WebhookLookupIndexes --project app/api. This runs without a database connection.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

if (!readdirSync("app/api/Migrations").some(name => name.endsWith("_WebhookLookupIndexes.cs"))) {
  throw new Error("Generate the WebhookLookupIndexes migration first");
}

const env = { ...process.env, ConnectionStrings__Database: "Host=127.0.0.1;Port=1;Database=offline;Username=placeholder;Password=placeholder" };
for (const [from, to, output] of [
  ["ProjectEvents", "WebhookLookupIndexes", "docs/schema/webhook-lookup-indexes.sql"],
  ["WebhookLookupIndexes", "ProjectEvents", "docs/schema/webhook-lookup-indexes-rollback.sql"],
]) {
  execFileSync("dotnet", ["ef", "migrations", "script", from, to, "--project", "app/api", "--configuration", "Release", "--output", output], { env, stdio: "inherit" });
  writeFileSync(output, readFileSync(output, "utf8").replace(/^﻿/, "").replace(/\n+$/, "\n"), "utf8");
}
