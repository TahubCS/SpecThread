using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SpecThread.Api.Migrations
{
    /// <inheritdoc />
    public partial class ProjectEvents : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "project_events",
                schema: "public",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, defaultValueSql: "gen_random_uuid()"),
                    project_id = table.Column<Guid>(type: "uuid", nullable: false),
                    action = table.Column<string>(type: "text", nullable: false),
                    actor = table.Column<string>(type: "text", nullable: false),
                    occurred_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    old_name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    new_name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    repository = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_project_events", x => x.id);
                    table.CheckConstraint("ck_project_events_action", "action IN ('created', 'renamed', 'archived', 'restored', 'connected', 'disconnected')");
                    table.CheckConstraint("ck_project_events_names", "(old_name IS NOT NULL) = (action = 'renamed') AND (new_name IS NOT NULL) = (action = 'renamed') AND (old_name IS NULL OR (length(btrim(old_name)) > 0 AND length(btrim(new_name)) > 0 AND old_name <> new_name))");
                    table.CheckConstraint("ck_project_events_repository", "(repository IS NOT NULL) = (action IN ('connected', 'disconnected')) AND (repository IS NULL OR length(btrim(repository)) > 0)");
                    table.ForeignKey(
                        name: "FK_project_events_projects_project_id",
                        column: x => x.project_id,
                        principalSchema: "public",
                        principalTable: "projects",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_project_events_user_actor",
                        column: x => x.actor,
                        principalSchema: "public",
                        principalTable: "user",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_project_events_actor",
                schema: "public",
                table: "project_events",
                column: "actor");

            migrationBuilder.CreateIndex(
                name: "IX_project_events_project_id_occurred_at_id",
                schema: "public",
                table: "project_events",
                columns: new[] { "project_id", "occurred_at", "id" });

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
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "project_events",
                schema: "public");
        }
    }
}
