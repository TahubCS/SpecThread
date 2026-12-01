using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SpecThread.Api.Migrations
{
    /// <inheritdoc />
    public partial class UserAccessibility : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "reduce_motion",
                schema: "public",
                table: "user_preferences",
                type: "text",
                nullable: false,
                defaultValue: "system");

            migrationBuilder.AddColumn<string>(
                name: "text_size",
                schema: "public",
                table: "user_preferences",
                type: "text",
                nullable: false,
                defaultValue: "default");

            migrationBuilder.AddColumn<bool>(
                name: "underline_links",
                schema: "public",
                table: "user_preferences",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddCheckConstraint(
                name: "ck_user_preferences_reduce_motion",
                schema: "public",
                table: "user_preferences",
                sql: "reduce_motion IN ('system', 'always', 'never')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_user_preferences_text_size",
                schema: "public",
                table: "user_preferences",
                sql: "text_size IN ('default', 'large', 'larger')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_user_preferences_reduce_motion",
                schema: "public",
                table: "user_preferences");

            migrationBuilder.DropCheckConstraint(
                name: "ck_user_preferences_text_size",
                schema: "public",
                table: "user_preferences");

            migrationBuilder.DropColumn(
                name: "reduce_motion",
                schema: "public",
                table: "user_preferences");

            migrationBuilder.DropColumn(
                name: "text_size",
                schema: "public",
                table: "user_preferences");

            migrationBuilder.DropColumn(
                name: "underline_links",
                schema: "public",
                table: "user_preferences");
        }
    }
}
