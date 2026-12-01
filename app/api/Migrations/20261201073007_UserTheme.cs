using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SpecThread.Api.Migrations
{
    /// <inheritdoc />
    public partial class UserTheme : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "theme",
                schema: "public",
                table: "user_preferences",
                type: "text",
                nullable: false,
                defaultValue: "light");

            migrationBuilder.AddCheckConstraint(
                name: "ck_user_preferences_theme",
                schema: "public",
                table: "user_preferences",
                sql: "theme IN ('light', 'dark', 'system')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_user_preferences_theme",
                schema: "public",
                table: "user_preferences");

            migrationBuilder.DropColumn(
                name: "theme",
                schema: "public",
                table: "user_preferences");
        }
    }
}
