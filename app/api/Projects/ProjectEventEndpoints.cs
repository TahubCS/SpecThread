using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using SpecThread.Api.Data;

namespace SpecThread.Api.Projects;

internal static class ProjectEventEndpoints
{
    // The caller saves this row in the same transaction as the project change.
    public static void Record(SpecThreadDbContext db, Guid projectId, string action, string actor, DateTime at,
        string? oldName = null, string? newName = null, string? repository = null) =>
        db.ProjectEvents.Add(new ProjectEvent
        {
            ProjectId = projectId,
            Action = action,
            Actor = actor,
            OccurredAt = at,
            OldName = oldName,
            NewName = newName,
            Repository = repository,
        });

    public static async Task<Results<Ok<List<ProjectEventResponse>>, NotFound>> List(
        Guid projectId, ClaimsPrincipal user, SpecThreadDbContext db, CancellationToken cancel)
    {
        if (!await db.ProjectsFor(user.CallerId()).AnyAsync(p => p.Id == projectId, cancel)) return TypedResults.NotFound();
        return TypedResults.Ok(await History(db, projectId).ToListAsync(cancel));
    }

    public static IQueryable<ProjectEventResponse> History(SpecThreadDbContext db, Guid projectId, int? limit = null)
    {
        var ordered = db.ProjectEvents.AsNoTracking().Where(e => e.ProjectId == projectId)
            .Join(db.Set<AuthUser>(), e => e.Actor, u => u.Id, (e, u) => new { Event = e, ActorName = u.Name })
            .OrderByDescending(row => row.Event.OccurredAt).ThenByDescending(row => row.Event.Id);
        var rows = limit is int count ? ordered.Take(count) : ordered;
        return rows.Select(row => new ProjectEventResponse(row.Event.Id, row.Event.Action, row.Event.Actor, row.Event.OccurredAt,
            new ProjectChange(row.ActorName, row.Event.OldName, row.Event.NewName, row.Event.Repository)));
    }
}

internal sealed record ProjectEventResponse(Guid Id, string Action, string Actor, DateTime OccurredAt, ProjectChange ProjectChange);
internal sealed record ProjectChange(string ActorName, string? OldName, string? NewName, string? Repository);
