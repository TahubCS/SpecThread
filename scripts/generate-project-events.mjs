// Run after dotnet ef migrations add ProjectEvents --project app/api. This runs without a database connection.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const directory = "app/api/Migrations";
const migration = readdirSync(directory).find(name => name.endsWith("_ProjectEvents.cs"));
if (!migration) throw new Error("Generate the ProjectEvents migration first");
const file = `${directory}/${migration}`;
const source = readFileSync(file, "utf8");
if (!source.includes("ENABLE ROW LEVEL SECURITY")) {
  const position = source.lastIndexOf("        }", source.indexOf("protected override void Down"));
  if (position < 0) throw new Error("Unexpected migration format");
  const added = `
            migrationBuilder.Sql("""
                ALTER TABLE public."project_events" ENABLE ROW LEVEL SECURITY;
                REVOKE ALL ON TABLE public."project_events" FROM PUBLIC;
                DO $security$
                BEGIN
                  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
                    REVOKE ALL ON TABLE public."project_events" FROM anon;
                  END IF;
                  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
                    REVOKE ALL ON TABLE public."project_events" FROM authenticated;
                  END IF;
                END $security$;
                """);

            migrationBuilder.Sql("""
                INSERT INTO public.project_events (project_id, action, actor, occurred_at)
                SELECT id, 'created', owner_user_id, created_at FROM public.projects;
                INSERT INTO public.project_events (project_id, action, actor, occurred_at, repository)
                SELECT project_id, 'connected', connected_by, connected_at, owner || '/' || name
                FROM public.project_repositories;
                """);
`;
  writeFileSync(file, source.slice(0, position) + added + source.slice(position));
}

const env = { ...process.env, ConnectionStrings__Database: "Host=127.0.0.1;Port=1;Database=offline;Username=placeholder;Password=placeholder" };
for (const [from, to, output] of [
  ["NotificationSettings", "ProjectEvents", "docs/schema/project-events.sql"],
  ["ProjectEvents", "NotificationSettings", "docs/schema/project-events-rollback.sql"],
]) {
  execFileSync("dotnet", ["ef", "migrations", "script", from, to, "--project", "app/api", "--configuration", "Release", "--output", output], { env, stdio: "inherit" });
  writeFileSync(output, readFileSync(output, "utf8").replace(/^﻿/, "").replace(/\n+$/, "\n"), "utf8");
}
