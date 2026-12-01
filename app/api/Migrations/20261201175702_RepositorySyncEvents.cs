using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SpecThread.Api.Migrations
{
    /// <inheritdoc />
    public partial class RepositorySyncEvents : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "repository_sync_events",
                schema: "public",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, defaultValueSql: "gen_random_uuid()"),
                    project_id = table.Column<Guid>(type: "uuid", nullable: false),
                    occurred_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    kind = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    github_event = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: true),
                    requirement_id = table.Column<Guid>(type: "uuid", nullable: true),
                    result = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    refreshes = table.Column<int>(type: "integer", nullable: true),
                    failure = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_repository_sync_events", x => x.id);
                    table.CheckConstraint("ck_repository_sync_events_kind", "kind IN ('delivery', 'refresh', 'verification_refresh')");
                    table.CheckConstraint("ck_repository_sync_events_result", "(kind = 'delivery' AND result IN ('received', 'queued', 'dropped')) OR (kind <> 'delivery' AND result IN ('saved', 'failed'))");
                    table.CheckConstraint("ck_repository_sync_events_shape", "(kind = 'delivery') = (github_event IS NOT NULL AND refreshes IS NOT NULL AND requirement_id IS NULL) AND (refreshes IS NULL OR refreshes >= 0) AND ((failure IS NOT NULL) = (result = 'failed'))");
                    table.ForeignKey(
                        name: "FK_repository_sync_events_projects_project_id",
                        column: x => x.project_id,
                        principalSchema: "public",
                        principalTable: "projects",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_repository_sync_events_requirements_requirement_id",
                        column: x => x.requirement_id,
                        principalSchema: "public",
                        principalTable: "requirements",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_repository_sync_events_project_id_occurred_at_id",
                schema: "public",
                table: "repository_sync_events",
                columns: new[] { "project_id", "occurred_at", "id" });

            migrationBuilder.CreateIndex(
                name: "IX_repository_sync_events_requirement_id",
                schema: "public",
                table: "repository_sync_events",
                column: "requirement_id");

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
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "repository_sync_events",
                schema: "public");
        }
    }
}
