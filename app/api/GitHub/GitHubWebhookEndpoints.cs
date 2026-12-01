using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using SpecThread.Api.Data;

namespace SpecThread.Api.GitHub;

// Receives the SpecThread GitHub App's webhook deliveries (ADR-086) so linked evidence and
// verification runs update when GitHub reports a change, without anyone pressing Refresh. A
// delivery is accepted only with a valid X-Hub-Signature-256 for GitHub:WebhookSecret; its
// payload is read only for the repository, the item it names, and the commit it concerns, and is
// never logged. The refresh itself runs afterwards, in GitHubWebhookWorker, with the same GitHub
// reads and saves as the manual refresh, so a lost delivery only means waiting for the next one
// or pressing Refresh.
internal static partial class GitHubWebhookEndpoints
{
    // GitHub sends payloads up to 25 MB; the events read here are far smaller.
    private const int MaxPayloadBytes = 1024 * 1024;
    private static readonly string[] Handled = ["issues", "pull_request", "check_run", "check_suite", "release", "workflow_run"];

    public static void MapGitHubWebhookEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapPost("/github/webhooks", Receive).WithName("ReceiveGitHubWebhook").WithTags("GitHub").AllowAnonymous()
            .Produces(StatusCodes.Status202Accepted).Produces(StatusCodes.Status401Unauthorized)
            .Produces(StatusCodes.Status413PayloadTooLarge).Produces(StatusCodes.Status503ServiceUnavailable);
    }

    private static async Task<IResult> Receive(
        HttpRequest request, IConfiguration configuration, SpecThreadDbContext db, GitHubWebhookQueue queue, GitHubWebhookDeliveries deliveries,
        ILoggerFactory loggers, CancellationToken cancel)
    {
        var logger = loggers.CreateLogger("SpecThread.Api.GitHub.Webhooks");
        var secret = configuration["GitHub:WebhookSecret"];
        if (string.IsNullOrWhiteSpace(secret))
        {
            return TypedResults.Problem("GitHub webhooks aren't set up on this server.", statusCode: StatusCodes.Status503ServiceUnavailable);
        }
        if (request.ContentLength > MaxPayloadBytes) return TypedResults.StatusCode(StatusCodes.Status413PayloadTooLarge);
        var body = await ReadBodyAsync(request, cancel);
        if (body is null) return TypedResults.StatusCode(StatusCodes.Status413PayloadTooLarge);
        if (!IsSigned(body, request.Headers["X-Hub-Signature-256"].ToString(), secret))
        {
            logger.LogWarning("Refused a GitHub webhook delivery without a valid signature.");
            return TypedResults.Problem("The delivery's signature is missing or wrong.", statusCode: StatusCodes.Status401Unauthorized);
        }

        // A delivery this process already queued is acknowledged without queueing it again, so a
        // replayed or repeated delivery costs no GitHub reads (ADR-093). Only accepted deliveries are
        // remembered, so a delivery that failed here is processed when GitHub sends it again.
        var deliveryId = request.Headers["X-GitHub-Delivery"].ToString();
        if (deliveries.Seen(deliveryId)) return TypedResults.StatusCode(StatusCodes.Status202Accepted);

        var name = request.Headers["X-GitHub-Event"].ToString();
        if (!Handled.Contains(name)) return TypedResults.StatusCode(StatusCodes.Status202Accepted);
        WebhookEvent? delivery;
        try
        {
            using var document = JsonDocument.Parse(body);
            delivery = Read(name, document.RootElement);
        }
        catch (JsonException)
        {
            return TypedResults.Problem("The delivery isn't JSON.", statusCode: StatusCodes.Status400BadRequest);
        }
        if (delivery is null)
        {
            deliveries.Remember(deliveryId);
            return TypedResults.StatusCode(StatusCodes.Status202Accepted);
        }

        var (projects, work) = await FindWorkAsync(db, delivery, cancel);
        var droppedWork = work.Where(item => queue.Enqueue(item) == GitHubWebhookQueue.Outcome.Dropped).ToList();
        var dropped = droppedWork.Count;
        deliveries.Remember(deliveryId);
        // Each connected project keeps a record of the delivery, for its Repository sync page (ADR-102).
        await RepositorySyncEndpoints.RecordAsync(db, projects.ConvertAll(project => RepositorySyncEndpoints.Delivery(project, name,
            work.Count(item => item.Repository.ProjectId == project), droppedWork.Count(item => item.Repository.ProjectId == project))), logger, cancel);
        logger.LogInformation("GitHub {Event} delivery queued {Count} refreshes.", name, work.Count - dropped);
        if (dropped > 0)
        {
            // The queue is full: these refreshes are lost until the next delivery or a manual refresh.
            logger.LogWarning("The webhook queue is full; {Dropped} refreshes from a GitHub {Event} delivery were dropped.", dropped, name);
        }
        return TypedResults.StatusCode(StatusCodes.Status202Accepted);
    }

    // What a delivery is about: the repository and installation, and either item numbers, a
    // commit, a release tag, or (for workflow runs) only the repository.
    internal sealed record WebhookEvent(string Name, long RepositoryId, long? InstallationId, int[] Numbers, string? Sha, string? Tag);

    private static async Task<byte[]?> ReadBodyAsync(HttpRequest request, CancellationToken cancel)
    {
        using var buffer = new MemoryStream();
        var chunk = new byte[81920];
        int read;
        while ((read = await request.Body.ReadAsync(chunk, cancel)) > 0)
        {
            if (buffer.Length + read > MaxPayloadBytes) return null;
            buffer.Write(chunk, 0, read);
        }
        return buffer.ToArray();
    }

    // GitHub signs the raw body with HMAC-SHA256 and sends "sha256=" and the hex digest.
    internal static bool IsSigned(byte[] body, string header, string secret)
    {
        const string prefix = "sha256=";
        if (!header.StartsWith(prefix, StringComparison.Ordinal)) return false;
        byte[] sent;
        try
        {
            sent = Convert.FromHexString(header[prefix.Length..]);
        }
        catch (FormatException)
        {
            return false;
        }
        var expected = HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), body);
        return CryptographicOperations.FixedTimeEquals(expected, sent);
    }

    // Reads only the fields the refresh needs. Unexpected shapes are acknowledged and ignored rather
    // than failing the delivery: a failed delivery is only sent again by the redelivery sweep
    // (ADR-093), which would read the same payload. GitHub itself never redelivers on its own.
    private static WebhookEvent? Read(string name, JsonElement root)
    {
        if (Long(Field(Field(root, "repository"), "id")) is not { } repoId) return null;
        var installation = Long(Field(Field(root, "installation"), "id"));
        switch (name)
        {
            case "issues":
                return Number(Field(root, "issue")) is { } issue ? new(name, repoId, installation, [issue], null, null) : null;
            case "pull_request":
                {
                    var pullRequest = Field(root, "pull_request");
                    if (Number(pullRequest) is not { } pull) return null;
                    // A pull request that closes an issue ("Closes #4") is suggested on the requirements
                    // that link that issue (ADR-056), so those are refreshed too.
                    var text = Text(Field(pullRequest, "body")) ?? "";
                    var mentioned = ClosingReference().Matches(text).Select(match => int.Parse(match.Groups[1].Value)).Take(20);
                    return new(name, repoId, installation, [pull, .. mentioned], null, null);
                }
            case "check_run":
            case "check_suite":
                {
                    var check = Field(root, name);
                    var sha = Text(Field(check, "head_sha"));
                    var pulls = Field(check, "pull_requests");
                    int[] numbers = pulls.ValueKind == JsonValueKind.Array
                        ? [.. pulls.EnumerateArray().Select(Number).OfType<int>()]
                        : [];
                    return sha is { Length: 40 } && IsHex(sha) ? new(name, repoId, installation, numbers, sha.ToLowerInvariant(), null) : null;
                }
            case "release":
                {
                    var tag = Text(Field(Field(root, "release"), "tag_name"));
                    return string.IsNullOrWhiteSpace(tag) ? null : new(name, repoId, installation, [], null, tag);
                }
            case "workflow_run":
                return new(name, repoId, installation, [], null, null);
            default:
                return null;
        }
    }

    // These never throw, whatever the payload's shape: a missing or mistyped field reads as absent.
    private static JsonElement Field(JsonElement element, string property) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(property, out var value) ? value : default;

    private static long? Long(JsonElement element) =>
        element.ValueKind == JsonValueKind.Number && element.TryGetInt64(out var value) ? value : null;

    private static string? Text(JsonElement element) => element.ValueKind == JsonValueKind.String ? element.GetString() : null;

    // The positive "number" of an issue or pull request object.
    private static int? Number(JsonElement item)
    {
        var number = Field(item, "number");
        return number.ValueKind == JsonValueKind.Number && number.TryGetInt32(out var value) && value > 0 ? value : null;
    }

    private static bool IsHex(string value) => value.All(Uri.IsHexDigit);

    [GeneratedRegex(@"\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d{1,9})\b", RegexOptions.IgnoreCase)]
    private static partial Regex ClosingReference();

    // The active requirements in active projects connected to the delivery's repository that the
    // delivery concerns: those linking the numbered items, the commit, or the release; for a
    // workflow run, those with a verification run GitHub hasn't finished.
    // Also returns the active projects connected to the delivery's repository, whether or not the
    // delivery concerns anything they link.
    private static async Task<(List<Guid> Projects, List<GitHubWebhookWork> Work)> FindWorkAsync(
        SpecThreadDbContext db, WebhookEvent delivery, CancellationToken cancel)
    {
        var repositories = await db.ProjectRepositories.AsNoTracking()
            .Where(r => r.RepositoryId == delivery.RepositoryId && (delivery.InstallationId == null || r.InstallationId == delivery.InstallationId))
            .Join(db.Projects.Where(p => p.ArchivedAt == null), r => r.ProjectId, p => p.Id, (r, p) => r)
            .ToListAsync(cancel);
        if (repositories.Count == 0) return ([], []);
        var projects = repositories.Select(r => r.ProjectId).ToList();
        var active = db.Requirements.Where(r => projects.Contains(r.ProjectId) && r.ArchivedAt == null);

        if (delivery.Name == "workflow_run")
        {
            var waiting = await db.VerificationRuns.AsNoTracking()
                .Where(run => run.RepositoryId == delivery.RepositoryId && run.Status != "completed")
                .Join(active, run => run.RequirementId, r => r.Id, (run, r) => new { r.Id, r.ProjectId })
                .Distinct().ToListAsync(cancel);
            return (projects, waiting.ConvertAll(x => new GitHubWebhookWork(x.Id, repositories.First(r => r.ProjectId == x.ProjectId), true)));
        }

        var numbers = delivery.Numbers;
        var linked = db.RequirementEvidence.AsNoTracking().Where(e => e.RepositoryId == delivery.RepositoryId);
        linked = delivery.Name switch
        {
            "release" => linked.Where(e => e.Kind == "release" && e.Tag == delivery.Tag),
            "check_run" or "check_suite" => linked.Where(e => e.Sha == delivery.Sha || e.MergeSha == delivery.Sha ||
                (numbers.Length > 0 && e.Kind == "pull_request" && e.Number != null && numbers.Contains(e.Number.Value))),
            _ => linked.Where(e => (e.Kind == "issue" || e.Kind == "pull_request") && e.Number != null && numbers.Contains(e.Number.Value)),
        };
        var found = await linked.Join(active, e => e.RequirementId, r => r.Id, (e, r) => new { r.Id, r.ProjectId }).Distinct().ToListAsync(cancel);
        return (projects, found.ConvertAll(x => new GitHubWebhookWork(x.Id, repositories.First(r => r.ProjectId == x.ProjectId), false)));
    }
}

// One refresh to run: a requirement's links, or its verification runs, against its project's repository.
internal sealed record GitHubWebhookWork(Guid RequirementId, ProjectRepository Repository, bool VerificationRuns);

// Holds the refreshes webhook deliveries asked for until the worker runs them. A requirement
// already waiting isn't queued twice. The queue lives in this process: a restart loses what is
// waiting, which the next delivery or a manual refresh makes up for.
internal sealed class GitHubWebhookQueue
{
    private const int Capacity = 500;
    private readonly Channel<GitHubWebhookWork> channel = Channel.CreateBounded<GitHubWebhookWork>(
        new BoundedChannelOptions(Capacity) { FullMode = BoundedChannelFullMode.DropWrite, SingleReader = true });
    private readonly HashSet<(Guid, bool)> waiting = [];
    private readonly Lock gate = new();

    public enum Outcome { Queued, AlreadyWaiting, Dropped }

    // Dropped means the queue was full; the caller logs it (ADR-093).
    public Outcome Enqueue(GitHubWebhookWork work)
    {
        lock (gate)
        {
            if (!waiting.Add((work.RequirementId, work.VerificationRuns))) return Outcome.AlreadyWaiting;
            if (channel.Writer.TryWrite(work)) return Outcome.Queued;
            waiting.Remove((work.RequirementId, work.VerificationRuns));
            return Outcome.Dropped;
        }
    }

    public async IAsyncEnumerable<GitHubWebhookWork> ReadAllAsync([System.Runtime.CompilerServices.EnumeratorCancellation] CancellationToken cancel)
    {
        await foreach (var work in channel.Reader.ReadAllAsync(cancel))
        {
            lock (gate) waiting.Remove((work.RequirementId, work.VerificationRuns));
            yield return work;
        }
    }
}

// The IDs (X-GitHub-Delivery) of the deliveries this process accepted most recently, so the same
// delivery is processed once (ADR-093). GitHub gives a redelivery the ID of the delivery it repeats,
// so a delivery that reached the queue isn't queued again when it is redelivered. Kept in memory
// and bounded: after a restart, or once an ID is older than the newest Capacity, a repeat is
// processed again, which only re-reads GitHub.
internal sealed class GitHubWebhookDeliveries
{
    private const int Capacity = 2000;
    private const int MaxIdLength = 100;
    private readonly HashSet<string> ids = new(StringComparer.Ordinal);
    private readonly Queue<string> order = new();
    private readonly Lock gate = new();

    public bool Seen(string id)
    {
        if (!IsUsable(id)) return false;
        lock (gate) return ids.Contains(id);
    }

    public void Remember(string id)
    {
        if (!IsUsable(id)) return;
        lock (gate)
        {
            if (!ids.Add(id)) return;
            order.Enqueue(id);
            if (order.Count > Capacity) ids.Remove(order.Dequeue());
        }
    }

    // A missing or oversized header is never remembered, so such deliveries are always processed.
    private static bool IsUsable(string id) => id.Length is > 0 and <= MaxIdLength;
}

// Runs the refreshes the webhook queued, one at a time, each in its own scope and database context.
internal sealed class GitHubWebhookWorker(
    GitHubWebhookQueue queue, EvidenceRefreshTracker tracker, IServiceScopeFactory scopes, ILoggerFactory loggers, ILogger<GitHubWebhookWorker> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var work in queue.ReadAllAsync(stoppingToken))
        {
            // Read before GitHub is, so a member's request made after this moment waits for the next refresh (ADR-096).
            var started = Clock.UtcNow();
            string? syncFailure;
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<SpecThreadDbContext>();
                var github = scope.ServiceProvider.GetRequiredService<IGitHubClient>();
                if (work.VerificationRuns)
                {
                    var failure = await VerificationEndpoints.RefreshRunsCoreAsync(db, github, work.RequirementId, work.Repository, stoppingToken);
                    if (failure != GitHubFailure.None) logger.LogWarning("A webhook refresh of verification runs failed: {Failure}.", failure);
                    syncFailure = RepositorySyncEndpoints.FailureOf(failure);
                }
                else
                {
                    var outcome = await EvidenceEndpoints.RefreshForWebhookAsync(db, github, work.RequirementId, work.Repository, stoppingToken);
                    if (outcome.Result != EvidenceEndpoints.Recheck.Ready)
                    {
                        logger.LogWarning("A background refresh of linked evidence ended {Result} ({Failure}).", outcome.Result, outcome.Failure);
                    }
                    else
                    {
                        // A pull request merged on GitHub is compared with the recorded releases (ADR-095).
                        await EvidenceEndpoints.CompareRecordedReleasesAsync(db, github, work.Repository, loggers, stoppingToken);
                    }
                    var problem = EvidenceEndpoints.ProblemFor(outcome, work.Repository)?.ProblemDetails;
                    tracker.Finished(work.RequirementId, started, problem?.Status, problem?.Detail);
                    syncFailure = RepositorySyncEndpoints.FailureOf(outcome);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception error)
            {
                // One failed refresh must not stop the worker; the next delivery or a manual refresh retries it.
                logger.LogError("A background refresh failed with {Error}.", error.GetType().Name);
                if (!work.VerificationRuns)
                {
                    tracker.Finished(work.RequirementId, started, StatusCodes.Status500InternalServerError, "The evidence could not be refreshed. Please try again.");
                }
                syncFailure = "error";
            }
            await RecordRefreshAsync(work, syncFailure, stoppingToken);
        }
    }

    // Keeps a record of the refresh for the project's Repository sync page (ADR-102), through a fresh
    // context: after a failed refresh the worker's context still holds what it read from GitHub,
    // which must not be saved.
    private async Task RecordRefreshAsync(GitHubWebhookWork work, string? failure, CancellationToken stoppingToken)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<SpecThreadDbContext>();
            await RepositorySyncEndpoints.RecordAsync(db,
                [RepositorySyncEndpoints.Refresh(work.Repository.ProjectId, work.RequirementId, work.VerificationRuns, failure)], logger, stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Shutting down: the record is skipped.
        }
    }
}
