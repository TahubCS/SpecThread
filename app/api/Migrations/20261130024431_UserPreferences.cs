using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SpecThread.Api.Migrations
{
    /// <inheritdoc />
    public partial class UserPreferences : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "user_preferences",
                schema: "public",
                columns: table => new
                {
                    user_id = table.Column<string>(type: "text", nullable: false),
                    time_zone = table.Column<string>(type: "text", nullable: false, defaultValue: "UTC"),
                    start_page = table.Column<string>(type: "text", nullable: false, defaultValue: "dashboard"),
                    start_team_id = table.Column<Guid>(type: "uuid", nullable: true),
                    show_archived_requirements = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false),
                    updated_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_user_preferences", x => x.user_id);
                    table.CheckConstraint("ck_user_preferences_start_page", "start_page IN ('dashboard', 'projects', 'team') AND (start_page = 'team') = (start_team_id IS NOT NULL)");
                    table.CheckConstraint("ck_user_preferences_time_zone", "length(time_zone) BETWEEN 1 AND 64");
                    table.ForeignKey(
                        name: "FK_user_preferences_teams_start_team_id",
                        column: x => x.start_team_id,
                        principalSchema: "public",
                        principalTable: "teams",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_user_preferences_user_user_id",
                        column: x => x.user_id,
                        principalSchema: "public",
                        principalTable: "user",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_user_preferences_start_team_id",
                schema: "public",
                table: "user_preferences",
                column: "start_team_id");

            migrationBuilder.Sql("""
                ALTER TABLE public."user_preferences" ENABLE ROW LEVEL SECURITY;
                REVOKE ALL ON TABLE public."user_preferences" FROM PUBLIC;
                DO $security$
                BEGIN
                  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
                    REVOKE ALL ON TABLE public."user_preferences" FROM anon;
                  END IF;
                  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
                    REVOKE ALL ON TABLE public."user_preferences" FROM authenticated;
                  END IF;
                END $security$;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "user_preferences",
                schema: "public");
        }
    }
}
