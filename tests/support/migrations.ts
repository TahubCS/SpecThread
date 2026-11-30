import { readdirSync } from "node:fs";
import path from "node:path";

/**
 * The number of EF Core migrations in app/api/Migrations, which is how many rows the test
 * database's "__EFMigrationsHistory" holds once every migration script has run
 * (scripts/test-database.mjs). Tests that roll migrations back expect this less the ones they
 * removed, so adding a migration needs no change to them.
 */
export function migrationCount(): number {
  return readdirSync(path.resolve("app/api/Migrations")).filter(name => /^\d{14}_\w+\.cs$/.test(name) && !name.endsWith(".Designer.cs")).length;
}
