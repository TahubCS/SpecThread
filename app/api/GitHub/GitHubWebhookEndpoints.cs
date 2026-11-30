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
        HttpRequest request, IConfiguration configuration, SpecThreadDbContext db, GitHubWebhookQueue queue, ILoggerFactory loggers,
        CancellationToken cancel)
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
        if (delivery is null) return TypedResults.StatusCode(StatusCodes.Status202Accepted);

        var work = await FindWorkAsync(db, delivery, cancel);
        foreach (var item in work) queue.Enqueue(item);
        logger.LogInformation("GitHub {Event} delivery queued {Count} refreshes.", name, work.Count);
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

    // Reads only the fields the refresh needs. Unexpected shapes are ignored rather than failing
    // the delivery, since GitHub retries failures and a retry would read the same payload.
    private static WebhookEvent? Read(string name, JsonElement root)
    {
        if (!root.TryGetProperty("repository", out var repository) || !repository.TryGetProperty("id", out var repositoryId) ||
            !repositoryId.TryGetInt64(out var repoId)) return null;
        long? installation = root.TryGetProperty("installation", out var install) && install.TryGetProperty("id", out var installId) &&
            installId.TryGetInt64(out var value) ? value : null;
        switch (name)
        {
            case "issues":
                return Number(root, "issue") is { } issue ? new(name, repoId, installation, [issue], null, null) : null;
            case "pull_request":
                {
                    if (Number(root, "pull_request") is not { } pull) return null;
                    // A pull request that closes an issue ("Closes #4") is suggested on the requirements
                    // that link that issue (ADR-056), so those are refreshed too.
                    var text = root.GetProperty("pull_request").TryGetProperty("body", out var body) && body.ValueKind == JsonValueKind.String
                        ? body.GetString() ?? "" : "";
                    var mentioned = ClosingReference().Matches(text).Select(match => int.Parse(match.Groups[1].Value)).Take(20);
                    return new(name, repoId, installation, [pull, .. mentioned], null, null);
                }
            case "check_run":
            case "check_suite":
                {
                    var check = root.TryGetProperty(name, out var element) ? element : default;
                    var sha = check.ValueKind == JsonValueKind.Object && check.TryGetProperty("head_sha", out var head) ? head.GetString() : null;
                    var numbers = check.ValueKind == JsonValueKind.Object && check.TryGetProperty("pull_requests", out var pulls) &&
                        pulls.ValueKind == JsonValueKind.Array
                        ? pulls.EnumerateArray().Select(pull => pull.TryGetProperty("number", out var n) && n.TryGetInt32(out var number) ? number : 0)
                            .Where(number => number > 0).ToArray()
                        : [];
                    return sha is { Length: 40 } && IsHex(sha) ? new(name, repoId, installation, numbers, sha.ToLowerInvariant(), null) : null;
                }
            case "release":
                {
                    var tag = root.TryGetProperty("release", out var release) && release.TryGetProperty("tag_name", out var tagName)
                        ? tagName.GetString() : null;
                    return string.IsNullOrWhiteSpace(tag) ? null : new(name, repoId, installation, [], null, tag);
                }
            case "workflow_run":
                return new(name, repoId, installation, [], null, null);
            default:
                return null;
        }
    }

    private static int? Number(JsonElement root, string property) =>
        root.TryGetProperty(property, out var item) && item.TryGetProperty("number", out var number) && number.TryGetInt32(out var value) &&
        value > 0 ? value : null;

    private static bool IsHex(string value) => value.All(Uri.IsHexDigit);

    [GeneratedRegex(@"\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d{1,9})\b", RegexOptions.IgnoreCase)]
    private static partial Regex ClosingReference();

    // The active requirements in active projects connected to the delivery's repository that the
    // delivery concerns: those linking the numbered items, the commit, or the release; for a
    // workflow run, those with a verification run GitHub hasn't finished.
    private static async Task<List<GitHubWebhookWork>> FindWorkAsync(SpecThreadDbContext db, WebhookEvent delivery, CancellationToken cancel)
    {
        var repositories = await db.ProjectRepositories.AsNoTracking()
            .Where(r => r.RepositoryId == delivery.RepositoryId && (delivery.InstallationId == null || r.InstallationId == delivery.InstallationId))
            .Join(db.Projects.Where(p => p.ArchivedAt == null), r => r.ProjectId, p => p.Id, (r, p) => r)
            .ToListAsync(cancel);
        if (repositories.Count == 0) return [];
        var projects = repositories.Select(r => r.ProjectId).ToList();
        var active = db.Requirements.Where(r => projects.Contains(r.ProjectId) && r.ArchivedAt == null);

        if (delivery.Name == "workflow_run")
        {
            var waiting = await db.VerificationRuns.AsNoTracking()
                .Where(run => run.RepositoryId == delivery.RepositoryId && run.Status != "completed")
                .Join(active, run => run.RequirementId, r => r.Id, (run, r) => new { r.Id, r.ProjectId })
                .Distinct().ToListAsync(cancel);
            return waiting.ConvertAll(x => new GitHubWebhookWork(x.Id, repositories.First(r => r.ProjectId == x.ProjectId), true));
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
        return found.ConvertAll(x => new GitHubWebhookWork(x.Id, repositories.First(r => r.ProjectId == x.ProjectId), false));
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

    public void Enqueue(GitHubWebhookWork work)
    {
        lock (gate)
        {
            if (!waiting.Add((work.RequirementId, work.VerificationRuns))) return;
            if (!channel.Writer.TryWrite(work)) waiting.Remove((work.RequirementId, work.VerificationRuns));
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

// Runs the refreshes the webhook queued, one at a time, each in its own scope and database context.
internal sealed class GitHubWebhookWorker(GitHubWebhookQueue queue, IServiceScopeFactory scopes, ILogger<GitHubWebhookWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var work in queue.ReadAllAsync(stoppingToken))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<SpecThreadDbContext>();
                var github = scope.ServiceProvider.GetRequiredService<IGitHubClient>();
                if (work.VerificationRuns)
                {
                    var failure = await VerificationEndpoints.RefreshRunsCoreAsync(db, github, work.RequirementId, work.Repository, stoppingToken);
                    if (failure != GitHubFailure.None) logger.LogWarning("A webhook refresh of verification runs failed: {Failure}.", failure);
                }
                else
                {
                    var outcome = await EvidenceEndpoints.RefreshForWebhookAsync(db, github, work.RequirementId, work.Repository, stoppingToken);
                    if (outcome.Result != EvidenceEndpoints.Recheck.Ready)
                    {
                        logger.LogWarning("A webhook refresh of linked evidence ended {Result} ({Failure}).", outcome.Result, outcome.Failure);
                    }
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception error)
            {
                // One failed refresh must not stop the worker; the next delivery or a manual refresh retries it.
                logger.LogError("A webhook refresh failed with {Error}.", error.GetType().Name);
            }
        }
    }
}
