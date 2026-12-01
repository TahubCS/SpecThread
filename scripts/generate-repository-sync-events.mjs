// Run after dotnet ef migrations add RepositorySyncEvents --project app/api. This runs without a database connection.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const directory = "app/api/Migrations";
const migration = readdirSync(directory).find(name => name.endsWith("_RepositorySyncEvents.cs"));
if (!migration) throw new Error("Generate the RepositorySyncEvents migration first");
const file = `${directory}/${migration}`;
const source = readFileSync(file, "utf8");
if (!source.includes("ENABLE ROW LEVEL SECURITY")) {
  const position = source.lastIndexOf("        }", source.indexOf("protected override void Down"));
  if (position < 0) throw new Error("Unexpected migration format");
  const added = `
            migrationBuilder.Sql("""
                ALTER TABLE public."repository_sync_events" ENABLE ROW LEVEL SECURITY;
                REVOKE ALL ON TABLE public."repository_sync_events" FROM PUBLIC;
                DO $security$
                BEGIN
                  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
                    REVOKE ALL ON TABLE public."repository_sync_events" FROM anon;
                  END IF;
                  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
                    REVOKE ALL ON TABLE public."repository_sync_events" FROM authenticated;
                  END IF;
                END $security$;
                """);
`;
  writeFileSync(file, source.slice(0, position) + added + source.slice(position));
}

const env = { ...process.env, ConnectionStrings__Database: "Host=127.0.0.1;Port=1;Database=offline;Username=placeholder;Password=placeholder" };
for (const [from, to, output] of [
  ["UserAccessibility", "RepositorySyncEvents", "docs/schema/repository-sync-events.sql"],
  ["RepositorySyncEvents", "UserAccessibility", "docs/schema/repository-sync-events-rollback.sql"],
]) {
  execFileSync("dotnet", ["ef", "migrations", "script", from, to, "--project", "app/api", "--configuration", "Release", "--output", output], { env, stdio: "inherit" });
  writeFileSync(output, readFileSync(output, "utf8").replace(/^﻿/, "").replace(/\n+$/, "\n"), "utf8");
}
