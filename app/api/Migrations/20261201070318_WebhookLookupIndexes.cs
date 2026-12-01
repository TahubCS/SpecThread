using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SpecThread.Api.Migrations
{
    /// <inheritdoc />
    public partial class WebhookLookupIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_verification_runs_repository_id_status",
                schema: "public",
                table: "verification_runs",
                columns: new[] { "repository_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_requirement_evidence_repository_id_merge_sha",
                schema: "public",
                table: "requirement_evidence",
                columns: new[] { "repository_id", "merge_sha" });

            migrationBuilder.CreateIndex(
                name: "IX_requirement_evidence_repository_id_number",
                schema: "public",
                table: "requirement_evidence",
                columns: new[] { "repository_id", "number" });

            migrationBuilder.CreateIndex(
                name: "IX_requirement_evidence_repository_id_sha",
                schema: "public",
                table: "requirement_evidence",
                columns: new[] { "repository_id", "sha" });

            migrationBuilder.CreateIndex(
                name: "IX_requirement_evidence_repository_id_tag",
                schema: "public",
                table: "requirement_evidence",
                columns: new[] { "repository_id", "tag" });

            migrationBuilder.CreateIndex(
                name: "IX_project_repositories_repository_id",
                schema: "public",
                table: "project_repositories",
                column: "repository_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_verification_runs_repository_id_status",
                schema: "public",
                table: "verification_runs");

            migrationBuilder.DropIndex(
                name: "IX_requirement_evidence_repository_id_merge_sha",
                schema: "public",
                table: "requirement_evidence");

            migrationBuilder.DropIndex(
                name: "IX_requirement_evidence_repository_id_number",
                schema: "public",
                table: "requirement_evidence");

            migrationBuilder.DropIndex(
                name: "IX_requirement_evidence_repository_id_sha",
                schema: "public",
                table: "requirement_evidence");

            migrationBuilder.DropIndex(
                name: "IX_requirement_evidence_repository_id_tag",
                schema: "public",
                table: "requirement_evidence");

            migrationBuilder.DropIndex(
                name: "IX_project_repositories_repository_id",
                schema: "public",
                table: "project_repositories");
        }
    }
}
