using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using SpecThread.Api.Data;
using SpecThread.Api.Projects;

namespace SpecThread.Api.GitHub;

// What happened while keeping a project's evidence in step with GitHub (ADR-102): the webhook
// deliveries about its repository and the background refreshes they, or a member, started, with
// why any refresh failed. Before this, a failure was only a log line nobody on the team could read.
// Every member reads it at GET /projects/{id}/repository/sync. Records are kept for 14 days.
internal static class RepositorySyncEndpoints
{
    public static readonly TimeSpan Keep = TimeSpan.FromDays(14);
    public const int MaxEvents = 100;

    public static void MapRepositorySyncEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/projects/{projectId:guid}/repository/sync", Get).WithName("GetRepositorySync").WithTags("GitHub")
            .WithMetadata(ProjectEndpoints.Unauthorized);
    }

    // The newest records first, at most MaxEvents, with when GitHub last sent a delivery about the
    // repository and how many refreshes failed in the last 24 hours. Archived projects included.
    private static async Task<Results<Ok<RepositorySyncResponse>, NotFound>> Get(
        Guid projectId, ClaimsPrincipal user, SpecThreadDbContext db, CancellationToken cancel)
    {
        if (!await db.ProjectsFor(user.CallerId()).AnyAsync(p => p.Id == projectId, cancel)) return TypedResults.NotFound();
        var repository = await db.ProjectRepositories.AsNoTracking().SingleOrDefaultAsync(r => r.ProjectId == projectId, cancel);
        var now = Clock.UtcNow();
        var recent = db.RepositorySyncEvents.AsNoTracking().Where(e => e.ProjectId == projectId && e.OccurredAt >= now - Keep);
        var rows = await recent.OrderByDescending(e => e.OccurredAt).ThenByDescending(e => e.Id).Take(MaxEvents + 1)
            .Select(e => new
            {
                Event = e,
                Title = db.Requirements.Where(r => r.Id == e.RequirementId).Select(r => r.Title).FirstOrDefault(),
            })
            .ToListAsync(cancel);
        var lastDelivery = await recent.Where(e => e.Kind == "delivery").MaxAsync(e => (DateTime?)e.OccurredAt, cancel);
        var failures = await recent.CountAsync(e => e.Result == "failed" && e.OccurredAt >= now.AddHours(-24), cancel);
        var events = rows.Take(MaxEvents).Select(row => new RepositorySyncEventResponse(
            row.Event.Id, row.Event.Kind, row.Event.GitHubEvent, row.Event.RequirementId, row.Title, row.Event.Result,
            row.Event.Refreshes, row.Event.Failure, row.Event.OccurredAt)).ToList();
        return TypedResults.Ok(new RepositorySyncResponse(
            repository is null ? null : $"{repository.Owner}/{repository.Name}", lastDelivery, failures, events, rows.Count > MaxEvents));
    }

    // Saves records, then drops the projects' records older than Keep. Never throws: keeping the
    // record must not fail the delivery or refresh it describes, so a failure is only logged by kind.
    // Pass a context nothing else has changed: SaveChanges saves everything it tracks.
    internal static async Task RecordAsync(SpecThreadDbContext db, IReadOnlyCollection<RepositorySyncEvent> events, ILogger logger, CancellationToken cancel)
    {
        if (events.Count == 0) return;
        try
        {
            db.RepositorySyncEvents.AddRange(events);
            await db.SaveChangesAsync(cancel);
            var projects = events.Select(e => e.ProjectId).Distinct().ToList();
            var before = Clock.UtcNow() - Keep;
            await db.RepositorySyncEvents.Where(e => projects.Contains(e.ProjectId) && e.OccurredAt < before).ExecuteDeleteAsync(cancel);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogWarning("Recording repository sync activity failed with {Error}.", error.GetType().Name);
        }
    }

    // A record of one webhook delivery for one project: how many refreshes it queued, and whether
    // any were dropped because the queue was full.
    internal static RepositorySyncEvent Delivery(Guid projectId, string gitHubEvent, int queued, int dropped) => new()
    {
        Id = Guid.NewGuid(),
        ProjectId = projectId,
        OccurredAt = Clock.UtcNow(),
        Kind = "delivery",
        GitHubEvent = gitHubEvent,
        Result = dropped > 0 ? "dropped" : queued > 0 ? "queued" : "received",
        Refreshes = dropped > 0 ? dropped : queued,
    };

    // A record of one background refresh of a requirement's links or verification runs.
    internal static RepositorySyncEvent Refresh(Guid projectId, Guid requirementId, bool verificationRuns, string? failure) => new()
    {
        Id = Guid.NewGuid(),
        ProjectId = projectId,
        OccurredAt = Clock.UtcNow(),
        Kind = verificationRuns ? "verification_refresh" : "refresh",
        RequirementId = requirementId,
        Result = failure is null ? "saved" : "failed",
        Failure = failure,
    };

    // Why a refresh didn't save, as a stable name the web app words for people; null when it saved.
    internal static string? FailureOf(EvidenceEndpoints.RefreshOutcome outcome) => outcome.Result switch
    {
        EvidenceEndpoints.Recheck.Ready => null,
        EvidenceEndpoints.Recheck.Changed => "changed",
        EvidenceEndpoints.Recheck.Archived => "archived",
        EvidenceEndpoints.Recheck.NotFound => "not_found",
        EvidenceEndpoints.Recheck.ReadOnly => "read_only",
        _ => FailureOf(outcome.Failure),
    };

    internal static string? FailureOf(GitHubFailure failure) => failure switch
    {
        GitHubFailure.None => null,
        GitHubFailure.NotConfigured => "not_configured",
        GitHubFailure.TokenRejected => "not_configured",
        GitHubFailure.NotInstalled => "not_installed",
        GitHubFailure.NotFound => "not_found",
        _ => "unavailable",
    };
}

// Repository is the connected repository's owner/name, or null when none is connected. More is
// true when older records than the MaxEvents shown are kept.
internal sealed record RepositorySyncResponse(
    string? Repository, DateTime? LastDeliveryAt, int FailuresLast24Hours, List<RepositorySyncEventResponse> Events, bool More);

internal sealed record RepositorySyncEventResponse(
    Guid Id, string Kind, string? GitHubEvent, Guid? RequirementId, string? RequirementTitle, string Result, int? Refreshes, string? Failure,
    DateTime OccurredAt);
