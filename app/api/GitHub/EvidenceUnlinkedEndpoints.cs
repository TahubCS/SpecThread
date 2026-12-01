using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using SpecThread.Api.Data;
using SpecThread.Api.Projects;

namespace SpecThread.Api.GitHub;

// Lists the connected repository's most recently updated issues and pull requests that no active
// requirement of the project links (ADR-087, US-54), so work outside the requirements is noticed.
// Any member reads it; linking goes through the requirement's evidence endpoint as usual.
// Nothing is stored.
internal static partial class EvidenceEndpoints
{
    private static void MapUnlinked(IEndpointRouteBuilder app)
    {
        app.MapGet("/projects/{projectId:guid}/repository/unlinked", ListUnlinked).WithName("ListUnlinkedGitHubActivity").WithTags("GitHub")
            .WithMetadata(ProjectEndpoints.Unauthorized)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status502BadGateway).ProducesProblem(StatusCodes.Status503ServiceUnavailable);
    }

    private static async Task<Results<Ok<UnlinkedActivityResponse>, NotFound, ProblemHttpResult>> ListUnlinked(
        Guid projectId, ClaimsPrincipal user, SpecThreadDbContext db, IGitHubClient github, CancellationToken cancel)
    {
        if (!await db.ProjectsFor(user.CallerId()).AnyAsync(p => p.Id == projectId, cancel)) return TypedResults.NotFound();
        var repository = await db.ProjectRepositories.AsNoTracking().SingleOrDefaultAsync(r => r.ProjectId == projectId, cancel);
        if (repository is null) return NoRepository();

        var fullName = $"{repository.Owner}/{repository.Name}";
        var recent = await github.ListRecentItemsAsync(repository.InstallationId, repository.Owner, repository.Name, cancel);
        if (recent.Failure != GitHubFailure.None) return Failed(recent.Failure, fullName);

        // Links held only by archived requirements don't count: nobody is tracing that work now.
        var linked = (await db.RequirementEvidence.AsNoTracking()
                .Where(e => e.RepositoryId == repository.RepositoryId && e.Number != null)
                .Join(db.Requirements.Where(r => r.ProjectId == projectId && r.ArchivedAt == null), e => e.RequirementId, r => r.Id, (e, _) => e.Number!.Value)
                .ToListAsync(cancel))
            .ToHashSet();
        var items = recent.Value!.Where(item => !linked.Contains(item.Number))
            .Select(item => new UnlinkedItem(item.Number, item.Kind, item.Title, item.State, item.Author, item.Url, item.UpdatedAt))
            .ToList();
        return TypedResults.Ok(new UnlinkedActivityResponse(fullName, recent.Value!.Count, items));
    }
}

// Checked is how many recently updated items GitHub returned; Items are those of them nothing links.
internal sealed record UnlinkedActivityResponse(string Repository, int Checked, List<UnlinkedItem> Items);

internal sealed record UnlinkedItem(int Number, string Kind, string Title, string State, string? Author, string Url, DateTimeOffset? UpdatedAt);
