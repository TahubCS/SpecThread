using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using SpecThread.Api.Data;
using SpecThread.Api.Projects;

namespace SpecThread.Api.GitHub;

// The verification runs of a whole project (ADR-089, US-56): the newest across all its
// requirements, and one run by its ID, each with the requirement it belongs to. Every member
// reads them; runs are still started per requirement (ADR-070). Nothing is read from GitHub here.
internal static partial class VerificationEndpoints
{
    public const int MaxProjectRuns = 100;

    private static void MapProjectRuns(RouteGroupBuilder settings)
    {
        settings.MapGet("/runs", ListProjectRuns).WithName("ListProjectVerificationRuns");
        settings.MapGet("/runs/{runId:guid}", GetProjectRun).WithName("GetProjectVerificationRun");
    }

    // Newest first, at most MaxProjectRuns; More says whether older runs exist.
    private static async Task<Results<Ok<ProjectVerificationRunsResponse>, NotFound>> ListProjectRuns(
        Guid projectId, ClaimsPrincipal user, SpecThreadDbContext db, CancellationToken cancel)
    {
        if (!await db.ProjectsFor(user.CallerId()).AnyAsync(p => p.Id == projectId, cancel)) return TypedResults.NotFound();
        var runs = await RunsOf(db, projectId)
            .OrderByDescending(run => run.RequestedAt).ThenByDescending(run => run.Id)
            .Take(MaxProjectRuns + 1).ToListAsync(cancel);
        var shown = runs.Take(MaxProjectRuns).ToList();
        return TypedResults.Ok(new ProjectVerificationRunsResponse(await WithRequirementsAsync(db, shown, cancel), runs.Count > MaxProjectRuns));
    }

    private static async Task<Results<Ok<ProjectVerificationRunResponse>, NotFound>> GetProjectRun(
        Guid projectId, Guid runId, ClaimsPrincipal user, SpecThreadDbContext db, CancellationToken cancel)
    {
        if (!await db.ProjectsFor(user.CallerId()).AnyAsync(p => p.Id == projectId, cancel)) return TypedResults.NotFound();
        var run = await RunsOf(db, projectId).SingleOrDefaultAsync(run => run.Id == runId, cancel);
        return run is null ? TypedResults.NotFound() : TypedResults.Ok((await WithRequirementsAsync(db, [run], cancel))[0]);
    }

    private static IQueryable<VerificationRun> RunsOf(SpecThreadDbContext db, Guid projectId) =>
        db.VerificationRuns.AsNoTracking().Where(run => db.Requirements.Any(r => r.Id == run.RequirementId && r.ProjectId == projectId));

    // Adds each run's requirement title and whether it is archived, in the runs' order.
    private static async Task<List<ProjectVerificationRunResponse>> WithRequirementsAsync(
        SpecThreadDbContext db, List<VerificationRun> runs, CancellationToken cancel)
    {
        var ids = runs.Select(run => run.RequirementId).Distinct().ToList();
        var requirements = await db.Requirements.AsNoTracking().Where(r => ids.Contains(r.Id))
            .Select(r => new { r.Id, r.Title, Archived = r.ArchivedAt != null }).ToDictionaryAsync(r => r.Id, cancel);
        return runs.ConvertAll(run => new ProjectVerificationRunResponse(
            ToResponse(run), requirements[run.RequirementId].Title, requirements[run.RequirementId].Archived));
    }
}

internal sealed record ProjectVerificationRunResponse(VerificationRunResponse Run, string RequirementTitle, bool RequirementArchived);

internal sealed record ProjectVerificationRunsResponse(List<ProjectVerificationRunResponse> Runs, bool More);
