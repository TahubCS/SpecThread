using System.Security.Claims;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using SpecThread.Api.Data;
using SpecThread.Api.Projects;
using SpecThread.Api.Requirements;
using SpecThread.Api.Teams;

namespace SpecThread.Api.GitHub;

// Links GitHub issues, pull requests, commits, and releases to a requirement (ADR-033, ADR-034,
// ADR-037), with the check results of commits and of pull requests' latest commits (ADR-035)
// and, for each release, which linked commits and merged pull requests its history includes. Any project member
// links, refreshes, and unlinks. What GitHub reported is stored, so it stays inspectable later.
// Every link made here is recorded as made by a person (ADR-036).
internal static partial class EvidenceEndpoints
{
    public const int MaxEvidence = 50;
    private const int MaxReferenceLength = 300;
    private const int MaxTagLength = 100;
    private const int MaxSearchLength = 200;
    private const int MaxSearchWords = 10;
    private static readonly JsonSerializerOptions CommitJson = new(JsonSerializerDefaults.Web);

    public static void MapEvidenceEndpoints(this IEndpointRouteBuilder app)
    {
        var evidence = app.MapGroup("/requirements/{requirementId:guid}/evidence").WithTags("Evidence")
            .WithMetadata(ProjectEndpoints.Unauthorized);
        evidence.MapGet("/", List).WithName("ListEvidence");
        evidence.MapGet("/search", Search).WithName("SearchEvidence")
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status502BadGateway).ProducesProblem(StatusCodes.Status503ServiceUnavailable);
        evidence.MapGet("/history", History).WithName("ListEvidenceHistory");
        MapSuggestions(evidence);
        MapUnlinked(app);
        evidence.MapPost("/", Link).WithName("LinkEvidence")
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status502BadGateway).ProducesProblem(StatusCodes.Status503ServiceUnavailable);
        evidence.MapPost("/refresh", Refresh).WithName("RefreshEvidence")
            .Produces<EvidenceRefreshStatus>(StatusCodes.Status202Accepted)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status502BadGateway).ProducesProblem(StatusCodes.Status503ServiceUnavailable);
        evidence.MapGet("/refresh", RefreshStatus).WithName("GetEvidenceRefreshStatus");
        evidence.MapDelete("/{evidenceId:guid}", Unlink).WithName("UnlinkEvidence")
            .ProducesProblem(StatusCodes.Status409Conflict);
        evidence.MapPost("/{evidenceId:guid}/move", Move).WithName("MoveEvidence")
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status502BadGateway).ProducesProblem(StatusCodes.Status503ServiceUnavailable);
    }

    private static async Task<Results<Ok<List<EvidenceResponse>>, NotFound>> List(
        Guid requirementId, ClaimsPrincipal user, SpecThreadDbContext db, CancellationToken cancel)
    {
        if (await FindAsync(db, user.CallerId(), requirementId, cancel) is null) return TypedResults.NotFound();
        return TypedResults.Ok(await ReadAsync(db, requirementId, cancel));
    }

    // Finds issues and pull requests of the connected repository by words in their titles
    // (ADR-054), saying which are linked already. Nothing is linked or stored.
    private static async Task<Results<Ok<EvidenceSearchResponse>, ValidationProblem, NotFound, ProblemHttpResult>> Search(
        Guid requirementId, string? q, ClaimsPrincipal user, SpecThreadDbContext db, IGitHubClient github, CancellationToken cancel)
    {
        var errors = new InputErrors();
        var text = errors.Required("q", q, MaxSearchLength);
        var words = (text ?? "").Replace("\"", " ", StringComparison.Ordinal)
            .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).ToList();
        if (text is not null && words.Count == 0) errors.Add("q", "Enter words from the title.");
        // Refused rather than cut short: a shorter search would find titles without every word.
        else if (words.Count > MaxSearchWords) errors.Add("q", $"Use at most {MaxSearchWords} words.");
        if (errors.Any) return TypedResults.ValidationProblem(errors.ToDictionary());

        var scope = await FindAsync(db, user.CallerId(), requirementId, cancel);
        if (scope is null) return TypedResults.NotFound();
        var repository = await db.ProjectRepositories.AsNoTracking().SingleOrDefaultAsync(r => r.ProjectId == scope.ProjectId, cancel);
        if (repository is null) return NoRepository();

        var found = await github.SearchItemsAsync(repository.InstallationId, repository.Owner, repository.Name, words, cancel);
        if (found.Failure != GitHubFailure.None) return Failed(found.Failure, $"{repository.Owner}/{repository.Name}");
        var linked = (await db.RequirementEvidence.AsNoTracking()
                .Where(e => e.RequirementId == requirementId && e.RepositoryId == repository.RepositoryId && e.Number != null)
                .Select(e => e.Number!.Value).ToListAsync(cancel))
            .ToHashSet();
        return TypedResults.Ok(new EvidenceSearchResponse(found.Value!.ConvertAll(item =>
            new EvidenceSearchItem(item.Number, item.Kind, item.Title, item.State, item.Author, item.Url, linked.Contains(item.Number)))));
    }

    // Every change to the requirement's links, newest first (ADR-054, ADR-056).
    private static async Task<Results<Ok<List<EvidenceEventResponse>>, NotFound>> History(
        Guid requirementId, ClaimsPrincipal user, SpecThreadDbContext db, CancellationToken cancel)
    {
        if (await FindAsync(db, user.CallerId(), requirementId, cancel) is null) return TypedResults.NotFound();
        var events = await db.RequirementEvidenceEvents.AsNoTracking().Where(e => e.RequirementId == requirementId)
            .OrderByDescending(e => e.OccurredAt).ThenByDescending(e => e.Id)
            .Select(e => new EvidenceEventResponse(e.Id, e.EvidenceId, e.Action, e.Kind, e.Label, e.Title, e.Actor, e.OccurredAt, e.OtherRequirementId,
                db.Requirements.Where(r => r.Id == e.OtherRequirementId).Select(r => r.Title).FirstOrDefault()))
            .ToListAsync(cancel);
        return TypedResults.Ok(events);
    }

    private static async Task<Results<Created<EvidenceResponse>, ValidationProblem, NotFound, ProblemHttpResult>> Link(
        Guid requirementId, LinkEvidenceRequest request, ClaimsPrincipal user, SpecThreadDbContext db, IGitHubClient github, ILoggerFactory loggers,
        CancellationToken cancel)
    {
        var errors = new InputErrors();
        var text = errors.Required("reference", request.Reference, MaxReferenceLength);
        var reference = text is null ? null : ParseReference(text);
        if (text is not null && reference is null)
        {
            errors.Add("reference", "Enter an issue or pull request number, a commit SHA, a release tag, or a GitHub link to one of them.");
        }
        if (errors.Any) return TypedResults.ValidationProblem(errors.ToDictionary());

        var userId = user.CallerId();
        var scope = await FindAsync(db, userId, requirementId, cancel);
        if (scope is null) return TypedResults.NotFound();
        if (!scope.CanEdit) return ProjectEndpoints.EditorsOnly();
        if (scope.Archived) return ProjectEndpoints.Archived();
        var repository = await db.ProjectRepositories.AsNoTracking().SingleOrDefaultAsync(r => r.ProjectId == scope.ProjectId, cancel);
        if (repository is null) return NoRepository();

        var fullName = $"{repository.Owner}/{repository.Name}";
        if (reference!.Repository is not null && !string.Equals(reference.Repository, fullName, StringComparison.OrdinalIgnoreCase))
        {
            errors.Add("reference", $"That link is not in {fullName}, the repository connected to this project.");
            return TypedResults.ValidationProblem(errors.ToDictionary());
        }
        // Tracked, because linking a change updates what the linked releases contain.
        var existing = await db.RequirementEvidence.Where(e => e.RequirementId == requirementId).ToListAsync(cancel);
        var here = existing.FindAll(e => e.RepositoryId == repository.RepositoryId);
        if (reference.Number is { } number && here.Exists(e => e.Number == number)) return AlreadyLinked($"#{number}");
        if (reference.Tag is { } wanted && here.Exists(e => e.Kind == "release" && e.Tag == wanted)) return AlreadyLinked($"Release {wanted}");
        if (existing.Count >= MaxEvidence) return LimitReached();

        var found = reference switch
        {
            { Number: { } issueNumber } => await github.GetItemAsync(repository.InstallationId, repository.RepositoryId, issueNumber, cancel),
            { Sha: { } sha } => await github.GetCommitAsync(repository.InstallationId, repository.RepositoryId, sha, cancel),
            _ => await github.GetReleaseAsync(repository.InstallationId, repository.RepositoryId, reference.Tag!, cancel),
        };
        if (found.Failure == GitHubFailure.NotFound)
        {
            errors.Add("reference", reference switch
            {
                { Number: not null } => $"GitHub has no issue or pull request #{reference.Number} in {fullName}.",
                { Sha: not null } => $"GitHub has no commit {reference.Sha} in {fullName}.",
                _ => $"GitHub has no release tagged {reference.Tag} in {fullName}.",
            });
            return TypedResults.ValidationProblem(errors.ToDictionary());
        }
        if (found.Failure != GitHubFailure.None) return Failed(found.Failure, fullName);
        // An abbreviated SHA, or a tag's exact spelling, is only known once GitHub has answered.
        if (found.Value!.Kind == "commit" && here.Exists(e => e.Kind == "commit" && e.Sha == found.Value.Sha)) return AlreadyLinked(Label(found.Value));
        if (found.Value.Kind == "release" && here.Exists(e => e.Kind == "release" && e.Tag == found.Value.Tag)) return AlreadyLinked(Label(found.Value));

        var saved = await SaveLinkAsync(db, github, repository, requirementId, userId, here, found.Value, "manual", "added", async (_, _) =>
        {
            // Linked by hand: there is nothing left to suggest.
            if (found.Value.Number is { } linked) await DropPendingAsync(db, requirementId, repository.RepositoryId, linked, cancel);
            return null;
        }, cancel);
        if (saved.Problem is not null) return saved.Problem;
        if (saved.Evidence is null) return TypedResults.NotFound();
        await CompareRecordedReleasesAsync(db, github, repository, loggers, cancel);
        return TypedResults.Created($"/requirements/{requirementId}/evidence/{saved.Evidence.Id}", ToResponse(saved.Evidence));
    }

    // Reads what the link needs from GitHub, then saves it with its history under the team lock.
    // `underLock` runs there first and may refuse. Evidence and Problem are both null when the
    // requirement is gone.
    private static async Task<SavedLink> SaveLinkAsync(
        SpecThreadDbContext db, IGitHubClient github, ProjectRepository repository, Guid requirementId, string userId, List<RequirementEvidence> here,
        GitHubItem found, string source, string action, Func<RequirementEvidence, DateTime, Task<ProblemHttpResult?>> underLock, CancellationToken cancel)
    {
        var fullName = $"{repository.Owner}/{repository.Name}";
        var checks = await ReadChecksAsync(github, repository, found.Kind, found.Sha, cancel);
        if (checks.Failure is not (GitHubFailure.None or GitHubFailure.NotFound)) return new(null, Failed(checks.Failure, fullName));

        var now = Clock.UtcNow();
        var evidence = new RequirementEvidence
        {
            Id = Guid.NewGuid(),
            RequirementId = requirementId,
            Kind = found.Kind,
            RepositoryId = repository.RepositoryId,
            RepositoryOwner = repository.Owner,
            RepositoryName = repository.Name,
            Number = found.Number,
            Title = "",
            Url = "",
            LinkedBy = userId,
            LinkedAt = now,
            Source = source,
        };
        Apply(evidence, found, now);
        ApplyChecks(evidence, checks, now);

        // A new release is compared with every linked change; a new change with every linked release.
        var contents = evidence.Kind == "release"
            ? await ReadContentsAsync(github, repository, [evidence], here, cancel)
            : await ReadContentsAsync(github, repository, here.FindAll(e => e.Kind == "release"), [evidence], cancel);
        if (contents != GitHubFailure.None) return new(null, Failed(contents, fullName));

        // GitHub was read without holding the team lock. Take it now and check again what the reads relied on.
        await using var transaction = await db.Database.BeginTransactionAsync(cancel);
        switch (await LockAndRecheckAsync(db, userId, requirementId, repository, cancel))
        {
            case Recheck.NotFound: return new(null, null);
            case Recheck.ReadOnly: return new(null, ProjectEndpoints.EditorsOnly());
            case Recheck.Archived: return new(null, ProjectEndpoints.Archived());
            case Recheck.Changed: return new(null, Changed());
        }
        // Counted again under the lock, so links added at the same time cannot pass the limit together.
        if (await db.RequirementEvidence.CountAsync(e => e.RequirementId == requirementId, cancel) >= MaxEvidence) return new(null, LimitReached());
        if (await underLock(evidence, now) is { } refused) return new(null, refused);

        db.RequirementEvidence.Add(evidence);
        Record(db, evidence, action, userId, now);
        try
        {
            await db.SaveChangesAsync(cancel);
        }
        catch (DbUpdateConcurrencyException)
        {
            // A linked release this link updates was removed meanwhile.
            return new(null, Changed());
        }
        catch (DbUpdateException)
        {
            // Two links of the same item at once: a unique index refused this one.
            return new(null, AlreadyLinked(Label(found)));
        }
        await transaction.CommitAsync(cancel);
        return new(evidence, null);
    }

    // Reads every linked issue, pull request, and release of the connected repository again, the
    // check results of pull requests and commits, and what each release contains. Nothing is saved
    // unless all of them were read. A commit itself is not read again, because it never changes.
    //
    // With `background=true` (ADR-096) the same refresh runs on the background worker that webhook
    // deliveries use, and the answer is 202 at once, so a refresh of many links never outlasts the
    // web app's request limit. GET .../evidence/refresh then says whether it is still updating and how
    // the last refresh ended. Who may refresh is checked here; the worker checks the requirement,
    // project, and repository again before saving, as for a webhook delivery.
    private static async Task<Results<Ok<List<EvidenceResponse>>, Accepted<EvidenceRefreshStatus>, NotFound, ProblemHttpResult>> Refresh(
        Guid requirementId, bool? background, ClaimsPrincipal user, SpecThreadDbContext db, IGitHubClient github, GitHubWebhookQueue queue,
        EvidenceRefreshTracker tracker, ILoggerFactory loggers, CancellationToken cancel)
    {
        var userId = user.CallerId();
        var scope = await FindAsync(db, userId, requirementId, cancel);
        if (scope is null) return TypedResults.NotFound();
        if (!scope.CanEdit) return ProjectEndpoints.EditorsOnly();
        if (scope.Archived) return ProjectEndpoints.Archived();
        var repository = await db.ProjectRepositories.AsNoTracking().SingleOrDefaultAsync(r => r.ProjectId == scope.ProjectId, cancel);
        if (repository is null) return NoRepository();

        if (background == true)
        {
            var previous = tracker.Request(requirementId);
            if (queue.Enqueue(new GitHubWebhookWork(requirementId, repository, false)) == GitHubWebhookQueue.Outcome.Dropped)
            {
                tracker.Restore(requirementId, previous);
                return TypedResults.Problem(
                    "SpecThread is reading GitHub for many requirements right now. Try again in a few minutes.", statusCode: StatusCodes.Status409Conflict);
            }
            return TypedResults.Accepted($"/requirements/{requirementId}/evidence/refresh", tracker.StatusOf(requirementId));
        }

        var outcome = await RefreshLinksAsync(db, github, requirementId, repository,
            () => LockAndRecheckAsync(db, userId, requirementId, repository, cancel), cancel);
        if (outcome.Result == Recheck.Ready) await CompareRecordedReleasesAsync(db, github, repository, loggers, cancel);
        return outcome.Result switch
        {
            Recheck.Ready => TypedResults.Ok(await ReadAsync(db, requirementId, cancel)),
            Recheck.NotFound => TypedResults.NotFound(),
            Recheck.ReadOnly => ProjectEndpoints.EditorsOnly(),
            Recheck.Archived => ProjectEndpoints.Archived(),
            Recheck.Changed => Changed(),
            _ => Failed(outcome.Failure, $"{repository.Owner}/{repository.Name}"),
        };
    }

    // Refreshes a requirement's links on behalf of nobody, for a GitHub webhook delivery (ADR-086):
    // the same reads and saves as Refresh, with the project's team locked and the requirement,
    // project, and repository checked again before saving, but no member to check.
    internal static async Task<RefreshOutcome> RefreshForWebhookAsync(
        SpecThreadDbContext db, IGitHubClient github, Guid requirementId, ProjectRepository repository, CancellationToken cancel) =>
        await RefreshLinksAsync(db, github, requirementId, repository, () => LockAndRecheckSystemAsync(db, requirementId, repository, cancel), cancel);

    internal sealed record RefreshOutcome(Recheck Result, GitHubFailure Failure = GitHubFailure.None);

    // Whether a background refresh of the requirement's links is waiting or running, and how the
    // last one ended, as the synchronous refresh would have answered it (ADR-096). Every member reads it.
    private static async Task<Results<Ok<EvidenceRefreshStatus>, NotFound>> RefreshStatus(
        Guid requirementId, ClaimsPrincipal user, SpecThreadDbContext db, EvidenceRefreshTracker tracker, CancellationToken cancel)
    {
        if (await FindAsync(db, user.CallerId(), requirementId, cancel) is null) return TypedResults.NotFound();
        return TypedResults.Ok(tracker.StatusOf(requirementId));
    }

    // The problem the synchronous refresh answers for an outcome; null when it was saved.
    internal static ProblemHttpResult? ProblemFor(RefreshOutcome outcome, ProjectRepository repository) => outcome.Result switch
    {
        Recheck.Ready => null,
        Recheck.NotFound => TypedResults.Problem("This requirement no longer exists.", statusCode: StatusCodes.Status404NotFound),
        Recheck.ReadOnly => ProjectEndpoints.EditorsOnly(),
        Recheck.Archived => ProjectEndpoints.Archived(),
        Recheck.Changed => Changed(),
        _ => Failed(outcome.Failure, $"{repository.Owner}/{repository.Name}"),
    };

    // Brings the project's recorded releases up to date with the changes just saved (ADR-095).
    // What the caller saved stands whatever happens here: a failure is only logged, by its kind.
    internal static async Task CompareRecordedReleasesAsync(
        SpecThreadDbContext db, IGitHubClient github, ProjectRepository repository, ILoggerFactory loggers, CancellationToken cancel)
    {
        var logger = loggers.CreateLogger("SpecThread.Api.GitHub.Releases");
        try
        {
            var failure = await ReleaseEndpoints.CompareNewChangesAsync(db, github, repository, cancel);
            if (failure != GitHubFailure.None) logger.LogWarning("Comparing recorded releases with new changes failed: {Failure}.", failure);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogWarning("Comparing recorded releases with new changes failed with {Error}.", error.GetType().Name);
        }
    }

    // The shared refresh: reads GitHub, then calls `lockAndRecheck` inside a transaction and saves
    // only when it answers Ready.
    private static async Task<RefreshOutcome> RefreshLinksAsync(SpecThreadDbContext db, IGitHubClient github, Guid requirementId,
        ProjectRepository repository, Func<Task<Recheck>> lockAndRecheck, CancellationToken cancel)
    {
        // Items linked from a repository connected earlier keep their last snapshot.
        var items = await db.RequirementEvidence
            .Where(e => e.RequirementId == requirementId && e.RepositoryId == repository.RepositoryId).ToListAsync(cancel);
        var now = Clock.UtcNow();
        // What each release pointed at and each change was before this refresh, so answers about
        // release contents that cannot have changed are kept instead of asked again.
        var before = items.ToDictionary(e => e.Id, e => (Sha: e.Sha, Change: ChangeSha(e), Contains: ReadContains(e)));

        // Read everything first, a few GitHub calls at a time; entities change only afterwards.
        if (items.Count > 0)
        {
            var token = await github.CheckInstallationAsync(repository.InstallationId, cancel);
            if (token != GitHubFailure.None) return new(Recheck.GitHubFailed, token);
        }
        var reads = await ReadConcurrentlyAsync(items, item => ReadItemAsync(github, repository, item, cancel), cancel);
        for (var index = 0; index < items.Count; index++)
        {
            var (item, (found, checks)) = (items[index], reads[index]);
            // An item deleted or moved on GitHub keeps its last snapshot, so the record stays inspectable.
            if (found?.Failure == GitHubFailure.NotFound) continue;
            if (found is { Failure: not GitHubFailure.None }) return new(Recheck.GitHubFailed, found.Failure);
            if (found is not null) Apply(item, found.Value!, now);
            if (checks.Failure is not (GitHubFailure.None or GitHubFailure.NotFound)) return new(Recheck.GitHubFailed, checks.Failure);
            ApplyChecks(item, checks, now);
        }
        foreach (var release in items.FindAll(e => e.Kind == "release")) release.Contains = null;
        // A commit cannot leave the history of the same release commit, so an earlier "included"
        // answer stands while both SHAs are unchanged. "Not included" is asked again, because it
        // may have come from a commit GitHub could not find at the time.
        var contents = await ReadContentsAsync(github, repository, items.FindAll(e => e.Kind == "release"), items, cancel,
            (release, change) => before[release.Id].Sha == release.Sha && before[change.Id].Change == ChangeSha(change) &&
                before[release.Id].Contains.GetValueOrDefault(change.Id));
        if (contents != GitHubFailure.None) return new(Recheck.GitHubFailed, contents);
        // Refreshing also looks for pull requests that close the linked issues (ADR-056).
        var mentions = await ReadMentionsAsync(github, repository, items, cancel);
        if (mentions.Failure != GitHubFailure.None) return new(Recheck.GitHubFailed, mentions.Failure);

        // GitHub was read without holding the team lock, which can take a while. Take it now and
        // check again what the reads relied on.
        await using var transaction = await db.Database.BeginTransactionAsync(cancel);
        var recheck = await lockAndRecheck();
        if (recheck != Recheck.Ready) return new(recheck);
        if (!await SaveSuggestionsAsync(db, requirementId, repository, mentions.Value!, now, cancel)) return new(Recheck.Changed);
        try
        {
            await db.SaveChangesAsync(cancel);
        }
        catch (DbUpdateConcurrencyException)
        {
            // A link was removed while GitHub was being read. Nothing is saved.
            return new(Recheck.Changed);
        }
        await transaction.CommitAsync(cancel);
        return new(Recheck.Ready);
    }

    private static async Task<Results<NoContent, NotFound, ProblemHttpResult>> Unlink(
        Guid requirementId, Guid evidenceId, ClaimsPrincipal user, SpecThreadDbContext db, CancellationToken cancel)
    {
        // Serialize with archiving and membership changes in this project's team.
        await using var transaction = await db.Database.BeginTransactionAsync(cancel);
        var userId = user.CallerId();
        var found = await RequirementEndpoints.LockForMember(db, userId, requirementId, cancel);
        if (found is null) return TypedResults.NotFound();
        if (!found.CanEdit) return ProjectEndpoints.EditorsOnly();
        if (found.Archived) return ProjectEndpoints.Archived();
        var evidence = await db.RequirementEvidence.SingleOrDefaultAsync(e => e.Id == evidenceId && e.RequirementId == requirementId, cancel);
        if (evidence is null) return TypedResults.NotFound();
        // The link goes; who removed it, and what it was, stay in the history (ADR-054).
        db.RequirementEvidence.Remove(evidence);
        Record(db, evidence, "removed", userId, Clock.UtcNow());
        await db.SaveChangesAsync(cancel);
        await transaction.CommitAsync(cancel);
        return TypedResults.NoContent();
    }

    private static void Record(
        SpecThreadDbContext db, RequirementEvidence evidence, string action, string userId, DateTime at, Guid? requirementId = null, Guid? otherRequirementId = null) =>
        db.RequirementEvidenceEvents.Add(new RequirementEvidenceEvent
        {
            Id = Guid.NewGuid(),
            RequirementId = requirementId ?? evidence.RequirementId,
            EvidenceId = evidence.Id,
            Action = action,
            Kind = evidence.Kind,
            Label = ReviewEndpoints.Label(evidence),
            Title = evidence.Title,
            Actor = userId,
            OccurredAt = at,
            OtherRequirementId = otherRequirementId,
        });

    // Null when the requirement does not exist or the caller is not a member of its project.
    private static Task<Scope?> FindAsync(SpecThreadDbContext db, string userId, Guid requirementId, CancellationToken cancel) =>
        db.Requirements.AsNoTracking().Where(r => r.Id == requirementId)
            .Join(db.ProjectsFor(userId), r => r.ProjectId, p => p.Id, (r, p) => new Scope(p.Id, r.ArchivedAt != null || p.ArchivedAt != null,
                db.Teams.Any(t => t.Id == p.TeamId && t.OwnerUserId == userId) ? TeamRoles.Owner
                    : db.TeamMembers.Where(m => m.TeamId == p.TeamId && m.UserId == userId).Select(m => m.Role).First()))
            .SingleOrDefaultAsync(cancel);

    internal enum Recheck { Ready, NotFound, ReadOnly, Archived, Changed, GitHubFailed }

    // Call inside a transaction, after reading GitHub and before saving. Locks the project's team,
    // then confirms that what the reads relied on still holds: the caller is a member, nothing is
    // archived, and the same repository is still connected.
    private static async Task<Recheck> LockAndRecheckAsync(
        SpecThreadDbContext db, string userId, Guid requirementId, ProjectRepository repository, CancellationToken cancel)
    {
        var found = await RequirementEndpoints.LockForMember(db, userId, requirementId, cancel);
        if (found is null) return Recheck.NotFound;
        if (!found.CanEdit) return Recheck.ReadOnly;
        if (found.Archived) return Recheck.Archived;
        var connected = await db.ProjectRepositories.AnyAsync(r => r.ProjectId == found.Requirement.ProjectId &&
            r.InstallationId == repository.InstallationId && r.RepositoryId == repository.RepositoryId, cancel);
        return connected ? Recheck.Ready : Recheck.Changed;
    }

    // The webhook's recheck (ADR-086): locks the project's team, then confirms the requirement and
    // its project are still there and active and the same repository is still connected.
    private static async Task<Recheck> LockAndRecheckSystemAsync(
        SpecThreadDbContext db, Guid requirementId, ProjectRepository repository, CancellationToken cancel)
    {
        var teamId = await db.Requirements.Where(r => r.Id == requirementId)
            .Join(db.Projects, r => r.ProjectId, p => p.Id, (r, p) => (Guid?)p.TeamId).SingleOrDefaultAsync(cancel);
        if (teamId is null || await TeamManagementEndpoints.LockTeam(db, teamId.Value, cancel) is null) return Recheck.NotFound;
        var state = await db.Requirements.Where(r => r.Id == requirementId)
            .Join(db.Projects, r => r.ProjectId, p => p.Id, (r, p) => new { r.ProjectId, Archived = r.ArchivedAt != null || p.ArchivedAt != null })
            .SingleOrDefaultAsync(cancel);
        if (state is null) return Recheck.NotFound;
        if (state.Archived) return Recheck.Archived;
        var connected = await db.ProjectRepositories.AnyAsync(r => r.ProjectId == state.ProjectId &&
            r.InstallationId == repository.InstallationId && r.RepositoryId == repository.RepositoryId, cancel);
        return connected ? Recheck.Ready : Recheck.Changed;
    }

    // Oldest first by GitHub's own date, so the list reads as a timeline.
    private static async Task<List<EvidenceResponse>> ReadAsync(SpecThreadDbContext db, Guid requirementId, CancellationToken cancel) =>
        (await db.RequirementEvidence.AsNoTracking().Where(e => e.RequirementId == requirementId)
            .OrderBy(e => e.GitHubCreatedAt).ThenBy(e => e.Number).ThenBy(e => e.Tag).ThenBy(e => e.Sha).ToListAsync(cancel)).ConvertAll(ToResponse);

    private static void Apply(RequirementEvidence evidence, GitHubItem item, DateTime now)
    {
        evidence.Kind = item.Kind;
        evidence.Sha = item.Sha;
        evidence.MergeSha = item.MergeSha;
        evidence.Tag = item.Tag;
        evidence.Prerelease = item.Prerelease;
        evidence.Title = item.Title;
        evidence.State = item.State;
        evidence.Author = item.Author;
        evidence.Url = item.Url;
        evidence.GitHubCreatedAt = item.CreatedAt;
        evidence.GitHubUpdatedAt = item.UpdatedAt;
        evidence.GitHubClosedAt = item.ClosedAt;
        evidence.Additions = item.Changes?.Additions;
        evidence.Deletions = item.Changes?.Deletions;
        evidence.ChangedFiles = item.Changes?.ChangedFiles;
        evidence.CommitCount = item.Changes?.CommitCount;
        evidence.Commits = item.Commits is null
            ? null
            : JsonSerializer.Serialize(item.Commits.ConvertAll(c => new EvidenceCommit(c.Sha, c.Message, c.Author, c.Date, c.Url)), CommitJson);
        evidence.RefreshedAt = now;
    }

    // Only commits and pull requests have checks: issues and releases are answered without asking GitHub.
    private static bool HasChecks(string kind, string? sha) => sha is not null && kind is "commit" or "pull_request";

    private static Task<GitHubResult<GitHubChecks>> ReadChecksAsync(
        IGitHubClient github, ProjectRepository repository, string kind, string? sha, CancellationToken cancel) =>
        HasChecks(kind, sha)
            ? github.GetChecksAsync(repository.InstallationId, repository.RepositoryId, sha!, cancel)
            : Task.FromResult(GitHubResult<GitHubChecks>.Fail(GitHubFailure.NotFound));

    // The commit that a release would contain: a commit itself, or a merged pull request's commit
    // on its target branch. Null for anything that cannot be in a release.
    internal static string? ChangeSha(RequirementEvidence evidence) => evidence.Kind switch
    {
        "commit" => evidence.Sha,
        "pull_request" when evidence.State == "merged" => evidence.MergeSha,
        _ => null,
    };

    // Asks GitHub, for each release, whether its history includes each change, and records the
    // answers on the release. Answers already recorded for other changes are kept, and so are
    // answers `known` says still hold.
    private static async Task<GitHubFailure> ReadContentsAsync(
        IGitHubClient github, ProjectRepository repository, List<RequirementEvidence> releases, List<RequirementEvidence> changes,
        CancellationToken cancel, Func<RequirementEvidence, RequirementEvidence, bool>? known = null)
    {
        var pairs = new List<(RequirementEvidence Release, RequirementEvidence Change, string Sha)>();
        foreach (var release in releases)
        {
            if (release.RepositoryId != repository.RepositoryId || release.Sha is null) continue;
            foreach (var change in changes)
            {
                if (change.RepositoryId != repository.RepositoryId || ChangeSha(change) is not { } sha) continue;
                pairs.Add((release, change, sha));
            }
        }
        var asked = pairs.FindAll(pair => known?.Invoke(pair.Release, pair.Change) != true);
        var answers = await ReadConcurrentlyAsync(asked,
            pair => github.IsAncestorAsync(repository.InstallationId, repository.RepositoryId, pair.Sha, pair.Release.Sha!, cancel), cancel);
        var failure = answers.Find(answer => answer.Failure != GitHubFailure.None);
        if (failure is not null) return failure.Failure;

        var answered = new Dictionary<(Guid Release, Guid Change), bool>();
        for (var index = 0; index < asked.Count; index++) answered[(asked[index].Release.Id, asked[index].Change.Id)] = answers[index].Value;
        foreach (var release in releases)
        {
            if (release.RepositoryId != repository.RepositoryId || release.Sha is null) continue;
            var contains = ReadContains(release);
            foreach (var (_, change, _) in pairs.Where(pair => pair.Release == release))
            {
                // A pair that was not asked is one `known` confirmed is still included.
                contains[change.Id] = answered.GetValueOrDefault((release.Id, change.Id), true);
            }
            release.Contains = JsonSerializer.Serialize(contains, CommitJson);
        }
        return GitHubFailure.None;
    }

    // Which linked changes a release's history includes, by evidence ID; empty when not yet read.
    private static Dictionary<Guid, bool> ReadContains(RequirementEvidence release) =>
        release.Contains is null ? [] : JsonSerializer.Deserialize<Dictionary<Guid, bool>>(release.Contains, CommitJson) ?? [];

    // An item's current state from GitHub, and its checks. Issues and releases are read again;
    // a commit never changes, so only its checks are. Found is null for a commit.
    private static async Task<(GitHubResult<GitHubItem>? Found, GitHubResult<GitHubChecks> Checks)> ReadItemAsync(
        IGitHubClient github, ProjectRepository repository, RequirementEvidence item, CancellationToken cancel)
    {
        GitHubResult<GitHubItem>? found = null;
        var (kind, sha) = (item.Kind, item.Sha);
        if (item.Kind != "commit")
        {
            found = item.Number is { } number
                ? await github.GetItemAsync(repository.InstallationId, repository.RepositoryId, number, cancel)
                : await github.GetReleaseAsync(repository.InstallationId, repository.RepositoryId, item.Tag!, cancel);
            if (found.Failure != GitHubFailure.None) return (found, GitHubResult<GitHubChecks>.Fail(GitHubFailure.NotFound));
            (kind, sha) = (found.Value!.Kind, found.Value.Sha);
        }
        return (found, await ReadChecksAsync(github, repository, kind, sha, cancel));
    }

    private const int MaxConcurrentReads = 4;

    // Runs `read` for every input with at most MaxConcurrentReads in flight, and returns the
    // results in input order. Reads must not touch the DbContext, which is not thread-safe.
    internal static async Task<List<TResult>> ReadConcurrentlyAsync<TInput, TResult>(
        IReadOnlyList<TInput> inputs, Func<TInput, Task<TResult>> read, CancellationToken cancel)
    {
        using var gate = new SemaphoreSlim(MaxConcurrentReads);
        var reads = inputs.Select(async input =>
        {
            await gate.WaitAsync(cancel);
            try
            {
                return await read(input);
            }
            finally
            {
                gate.Release();
            }
        }).ToList();
        return [.. await Task.WhenAll(reads)];
    }

    // Stores what was read. Checks GitHub would not let the app read are stored as null, with the time of the attempt.
    private static void ApplyChecks(RequirementEvidence evidence, GitHubResult<GitHubChecks> checks, DateTime now)
    {
        if (!HasChecks(evidence.Kind, evidence.Sha))
        {
            (evidence.Checks, evidence.CheckCount, evidence.ChecksReadAt) = (null, null, null);
            return;
        }
        evidence.Checks = checks.Value is null
            ? null
            : JsonSerializer.Serialize(checks.Value.Items.ConvertAll(c => new EvidenceCheck(c.Name, c.Result, c.Url, c.StartedAt, c.CompletedAt, c.Kind, c.Superseded)), CommitJson);
        evidence.CheckCount = checks.Value?.Total;
        evidence.ChecksReadAt = now;
    }

    // Accepts, in this order: "42" or "#42"; a commit SHA of 7 to 40 hex digits; a github.com link
    // to an issue, pull request, commit, or release; and any other text without spaces, which is
    // read as a release tag. So a tag made only of digits, or one that looks like a SHA, has to be
    // given as its release link. Null when it is none of these.
    internal static EvidenceReference? ParseReference(string text)
    {
        var plain = NumberPattern().Match(text);
        if (plain.Success) return int.TryParse(plain.Groups[1].ValueSpan, out var number) && number > 0 ? new EvidenceReference(number, null, null, null) : null;
        if (ShaPattern().IsMatch(text)) return new EvidenceReference(null, text.ToLowerInvariant(), null, null);

        var link = LinkPattern().Match(text);
        if (link.Success)
        {
            return int.TryParse(link.Groups[3].ValueSpan, out var linked) && linked > 0
                ? new EvidenceReference(linked, null, null, $"{link.Groups[1].Value}/{link.Groups[2].Value}")
                : null;
        }
        var commit = CommitLinkPattern().Match(text);
        if (commit.Success)
        {
            return new EvidenceReference(null, commit.Groups[3].Value.ToLowerInvariant(), null, $"{commit.Groups[1].Value}/{commit.Groups[2].Value}");
        }
        var release = ReleaseLinkPattern().Match(text);
        if (release.Success)
        {
            var tag = Uri.UnescapeDataString(release.Groups[3].Value);
            return IsTag(tag) ? new EvidenceReference(null, null, tag, $"{release.Groups[1].Value}/{release.Groups[2].Value}") : null;
        }
        // Anything that looks like a link was meant as one, and none of the known kinds matched.
        return IsTag(text) && !text.Contains("://", StringComparison.Ordinal) ? new EvidenceReference(null, null, text, null) : null;
    }

    private static bool IsTag(string text) => text.Length is > 0 and <= MaxTagLength && !text.Any(c => char.IsWhiteSpace(c) || char.IsControl(c));

    [GeneratedRegex(@"^#?(\d{1,9})$")]
    private static partial Regex NumberPattern();

    [GeneratedRegex(@"^[0-9a-fA-F]{7,40}$")]
    private static partial Regex ShaPattern();

    [GeneratedRegex(@"^https://github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)/(?:issues|pull)/(\d{1,9})(?:[/?#](?!commits/).*)?$")]
    private static partial Regex LinkPattern();

    // A commit's own page, or a commit opened from inside a pull request.
    [GeneratedRegex(@"^https://github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)/(?:commit|pull/\d{1,9}/commits)/([0-9a-fA-F]{7,40})(?:[/?#].*)?$")]
    private static partial Regex CommitLinkPattern();

    // A release's page. The tag may contain slashes and percent-encoded characters.
    [GeneratedRegex(@"^https://github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)/releases/tag/([^?#\s]+)(?:[?#].*)?$")]
    private static partial Regex ReleaseLinkPattern();

    private static string Label(GitHubItem item) => item switch
    {
        { Number: { } number } => $"#{number}",
        { Kind: "release" } => $"Release {item.Tag}",
        _ => $"Commit {item.Sha![..7]}",
    };

    private static ProblemHttpResult NoRepository() =>
        TypedResults.Problem("Connect a GitHub repository to this project first.", statusCode: StatusCodes.Status409Conflict);

    private static ProblemHttpResult LimitReached() =>
        TypedResults.Problem($"A requirement can have at most {MaxEvidence} evidence links.", statusCode: StatusCodes.Status409Conflict);

    private static ProblemHttpResult Changed() => TypedResults.Problem(
        "The evidence changed while it was being read from GitHub. Reload and try again.", statusCode: StatusCodes.Status409Conflict);

    private static ProblemHttpResult AlreadyLinked(string label) =>
        TypedResults.Problem($"{label} is already linked to this requirement.", statusCode: StatusCodes.Status409Conflict);

    private static ProblemHttpResult Failed(GitHubFailure failure, string fullName) => failure == GitHubFailure.NotInstalled
        ? TypedResults.Problem($"The SpecThread app is no longer installed on {fullName}. Connect the repository again.", statusCode: StatusCodes.Status409Conflict)
        : RepositoryEndpoints.Failed(failure);

    private static EvidenceResponse ToResponse(RequirementEvidence e) => new(
        e.Id, e.RequirementId, e.Kind, e.Number, e.Sha, e.Tag, e.Prerelease, e.Title, e.State, e.Author, e.Url, $"{e.RepositoryOwner}/{e.RepositoryName}",
        e.GitHubCreatedAt, e.GitHubUpdatedAt, e.GitHubClosedAt, e.Additions, e.Deletions, e.ChangedFiles, e.CommitCount,
        e.Commits is null ? null : JsonSerializer.Deserialize<List<EvidenceCommit>>(e.Commits, CommitJson),
        e.Checks is null ? null : JsonSerializer.Deserialize<List<EvidenceCheck>>(e.Checks, CommitJson), e.CheckCount, e.ChecksReadAt,
        e.Contains is null ? null : JsonSerializer.Deserialize<Dictionary<Guid, bool>>(e.Contains, CommitJson),
        e.Source, e.LinkedBy, e.LinkedAt, e.RefreshedAt);

    // `Role` is the caller's team role when read, before any lock; writes check it again under the lock.
    private sealed record Scope(Guid ProjectId, bool Archived, string Role)
    {
        public bool CanEdit => TeamRoles.CanEdit(Role);
    }

    private sealed record SavedLink(RequirementEvidence? Evidence, ProblemHttpResult? Problem);
}

internal sealed record EvidenceReference(int? Number, string? Sha, string? Tag, string? Repository);

internal sealed record LinkEvidenceRequest(string? Reference);

internal sealed record EvidenceSearchItem(int Number, string Kind, string Title, string State, string? Author, string Url, bool Linked);

internal sealed record EvidenceSearchResponse(List<EvidenceSearchItem> Items);

// Kind, Label, and Title are the link's as it was then. A move names the requirement on its other side.
internal sealed record EvidenceEventResponse(
    Guid Id, Guid EvidenceId, string Action, string Kind, string Label, string Title, string Actor, DateTime OccurredAt,
    Guid? OtherRequirementId, string? OtherRequirementTitle);

internal sealed record EvidenceCommit(string Sha, string Message, string? Author, DateTime Date, string Url);

// One run of a check. StartedAt and Superseded are absent from checks stored before ADR-063,
// which listed only the latest run of each check; read that way, every such run is current.
internal sealed record EvidenceCheck(
    string Name, string Result, string? Url, DateTime? StartedAt, DateTime? CompletedAt, string Kind, bool Superseded = false);

internal sealed record EvidenceResponse(
    Guid Id, Guid RequirementId, string Kind, int? Number, string? Sha, string? Tag, bool? Prerelease,
    string Title, string? State, string? Author, string Url, string Repository,
    DateTime GithubCreatedAt, DateTime GithubUpdatedAt, DateTime? GithubClosedAt,
    int? Additions, int? Deletions, int? ChangedFiles, int? CommitCount, List<EvidenceCommit>? Commits,
    List<EvidenceCheck>? Checks, int? CheckCount, DateTime? ChecksReadAt, Dictionary<Guid, bool>? Contains,
    string Source, string LinkedBy, DateTime LinkedAt, DateTime RefreshedAt);
