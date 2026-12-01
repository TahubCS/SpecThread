using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace SpecThread.Api.GitHub;

// A repository the signed-in GitHub user can reach through one installation of the GitHub App.
internal sealed record GitHubRepository(long InstallationId, long RepositoryId, string Owner, string Name, bool IsPrivate);

internal sealed record GitHubRepositoryList(List<GitHubRepository> Repositories, bool Truncated);

// One commit as GitHub reports it. Message is the first line only.
internal sealed record GitHubCommit(string Sha, string Message, string? Author, DateTime Date, string Url);

// Lines added and removed and files changed, and for a pull request how many commits it has.
internal sealed record GitHubChanges(int Additions, int Deletions, int ChangedFiles, int? CommitCount);

// An issue, pull request, commit, or release as GitHub reports it now. Issues and pull requests
// have a number and a state ("open", "closed", or "merged"); commits and releases have neither.
// Sha is the commit, a pull request's latest commit, or the commit a release's tag points at.
// Commits lists a pull request's commits, oldest first.
internal sealed record GitHubItem(
    string Kind, int? Number, string? Sha, string Title, string? State, string? Author, string Url,
    DateTime CreatedAt, DateTime UpdatedAt, DateTime? ClosedAt, GitHubChanges? Changes, List<GitHubCommit>? Commits)
{
    // A merged pull request's commit on its target branch. After a squash or rebase merge this,
    // not Sha, is the commit that later releases contain.
    public string? MergeSha { get; init; }

    // A release's tag, and whether GitHub marks it as a pre-release.
    public string? Tag { get; init; }

    public bool? Prerelease { get; init; }
}

// An issue or pull request found by searching titles. State is "open", "closed", or "merged".
internal sealed record GitHubSearchItem(int Number, string Kind, string Title, string State, string? Author, string Url, DateTimeOffset? UpdatedAt = null);

// A pull request of the repository that mentions an issue. Body is its description, for finding
// the reference in; it is read for this request only and is never stored or logged.
internal sealed record GitHubMention(int Number, string Title, string State, string? Author, string Url, string Body);

// The pull requests found in an issue's timeline. Truncated means reading stopped at the page
// limit, so one that is not listed may still mention the issue.
internal sealed record GitHubMentions(List<GitHubMention> Items, bool Truncated);

// One attempt to deliver the app webhook, as GitHub lists it (ADR-093). StatusCode is what the API
// answered; 0 when GitHub got no answer, for example after its 10-second timeout.
internal sealed record GitHubWebhookDelivery(long Id, string Guid, DateTime DeliveredAt, int StatusCode);

// One run of an automated check on a commit. Result is "passed", "failed", "running", "skipped",
// "cancelled", or "neutral". Kind is "check" (a check run) or "status" (an older commit status).
// Superseded means a later run of the same check exists on the commit (ADR-063).
internal sealed record GitHubCheck(
    string Name, string Result, string? Url, DateTime? StartedAt, DateTime? CompletedAt, string Kind, bool Superseded);

// The checks GitHub reports for a commit: the first ones read, and how many there are in all.
internal sealed record GitHubChecks(List<GitHubCheck> Items, int Total);

// A GitHub Actions workflow: its name and file path. Active is false when it has been disabled.
internal sealed record GitHubWorkflow(string Name, string Path, bool Active);

// One run of a workflow. Result is "running" until it completes, then "passed", "failed",
// "cancelled", "skipped", or "neutral", as for checks (ADR-035). Url is its page on GitHub, with its logs.
internal sealed record GitHubWorkflowRun(long Id, string Result, string Url, DateTime? StartedAt, DateTime? CompletedAt);

internal enum GitHubFailure
{
    None,
    // The GitHub App settings are missing or GitHub rejects them.
    NotConfigured,
    // GitHub does not accept the user's token.
    TokenRejected,
    // The installation, repository, issue, or pull request does not exist, or this caller cannot see it.
    NotFound,
    // The app is no longer installed where the repository was connected.
    NotInstalled,
    // GitHub could not be reached, is rate limiting, or answered with something unexpected.
    Unavailable,
}

internal sealed record GitHubResult<T>(GitHubFailure Failure, T? Value)
{
    public static GitHubResult<T> Ok(T value) => new(GitHubFailure.None, value);

    public static GitHubResult<T> Fail(GitHubFailure failure) => new(failure, default);
}

// The only place the API talks to GitHub (ADR-032). User tokens are passed through for
// one call and are never stored or logged.
internal interface IGitHubClient
{
    // Where a user installs the GitHub App, or null when the app's public name is not configured.
    string? InstallUrl { get; }

    // Repositories the user can reach through any installation of the app.
    Task<GitHubResult<GitHubRepositoryList>> ListRepositoriesAsync(string userToken, CancellationToken cancel);

    // One repository, only if the user can reach it through that installation.
    Task<GitHubResult<GitHubRepository>> FindRepositoryAsync(string userToken, long installationId, long repositoryId, CancellationToken cancel);

    // Confirms the API can act as the app on that installation.
    Task<GitHubFailure> CheckInstallationAsync(long installationId, CancellationToken cancel);

    // Reads one issue or pull request of a connected repository, acting as the app.
    Task<GitHubResult<GitHubItem>> GetItemAsync(long installationId, long repositoryId, int number, CancellationToken cancel);

    // Reads one commit of a connected repository by its full or abbreviated SHA, acting as the app.
    Task<GitHubResult<GitHubItem>> GetCommitAsync(long installationId, long repositoryId, string sha, CancellationToken cancel);

    // Reads one published release of a connected repository by its tag, acting as the app.
    Task<GitHubResult<GitHubItem>> GetReleaseAsync(long installationId, long repositoryId, string tag, CancellationToken cancel);

    // Reports whether one commit is in the history of another, acting as the app. A commit the
    // repository no longer has is in no history.
    Task<GitHubResult<bool>> IsAncestorAsync(long installationId, long repositoryId, string ancestorSha, string descendantSha, CancellationToken cancel);

    // Reads the check runs and commit statuses of a commit, acting as the app. NotFound means
    // GitHub does not let the app read them, for example because a permission was not granted.
    Task<GitHubResult<GitHubChecks>> GetChecksAsync(long installationId, long repositoryId, string sha, CancellationToken cancel);

    // Issues and pull requests of owner/name whose titles contain every word, in GitHub's order
    // of best match, at most MaxSearchResults of them (ADR-054).
    Task<GitHubResult<List<GitHubSearchItem>>> SearchItemsAsync(
        long installationId, string owner, string name, IReadOnlyList<string> words, CancellationToken cancel);

    // The issues and pull requests of owner/name updated most recently, newest first, at most
    // MaxRecentItems of them (ADR-087).
    Task<GitHubResult<List<GitHubSearchItem>>> ListRecentItemsAsync(long installationId, string owner, string name, CancellationToken cancel);

    // Whether the repository has an active GitHub Actions workflow with this file name, acting as
    // the app (ADR-070). NotFound when it has none, or the app lacks the Actions permission.
    Task<GitHubResult<GitHubWorkflow>> GetWorkflowAsync(long installationId, long repositoryId, string workflow, CancellationToken cancel);

    // Starts the workflow on a branch with one input, specthread_run, which the workflow puts in
    // its run name so the run can be found again (ADR-070). NotFound when GitHub refuses it.
    Task<GitHubResult<bool>> DispatchWorkflowAsync(
        long installationId, long repositoryId, string workflow, string branch, string runName, CancellationToken cancel);

    // The newest run of the workflow started by workflow_dispatch since createdSince whose name
    // contains runName, or null when GitHub doesn't list one yet (ADR-070). Reads up to 500 runs.
    Task<GitHubResult<GitHubWorkflowRun?>> FindWorkflowRunAsync(
        long installationId, long repositoryId, string workflow, string runName, DateTime createdSince, CancellationToken cancel);

    // Pull requests of owner/name that mention the issue, from its timeline (ADR-056). NotFound
    // when the issue can't be read.
    Task<GitHubResult<GitHubMentions>> ListMentionsAsync(
        long installationId, long repositoryId, string owner, string name, int issueNumber, CancellationToken cancel);

    // The app webhook's delivery attempts since `since`, newest first, acting as the app itself
    // (ADR-093). Reads at most MaxDeliveryPages pages of 100.
    Task<GitHubResult<List<GitHubWebhookDelivery>>> ListWebhookDeliveriesAsync(DateTime since, CancellationToken cancel);

    // Asks GitHub to send one delivery attempt again, acting as the app itself (ADR-093).
    Task<GitHubFailure> RedeliverWebhookAsync(long deliveryId, CancellationToken cancel);
}

internal sealed class GitHubClient(HttpClient http, IConfiguration configuration, ILogger<GitHubClient> logger) : IGitHubClient
{
    private const int PageSize = 100;
    private const int MaxListPages = 5;
    private const int MaxListedRepositories = 500;
    private const int MaxSearchPages = 30;
    public const int MaxSearchResults = 20;
    public const int MaxRecentItems = 50;
    private const int MaxCommitMessageLength = 300;
    private const int MaxCheckNameLength = 200;
    private const int MaxReleaseNameLength = 300;
    private const int MaxDeliveryPages = 10;
    private const int MaxDeliveryGuidLength = 100;

    // Installation tokens created by this instance. A client lives for one API request, so a
    // refresh of many items asks GitHub for a token once per installation, not once per item.
    private readonly ConcurrentDictionary<long, string> installationTokens = [];

    public static void Configure(HttpClient client)
    {
        client.Timeout = TimeSpan.FromSeconds(10);
        client.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
        client.DefaultRequestHeaders.Add("X-GitHub-Api-Version", "2022-11-28");
        client.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("SpecThread", "1.0"));
    }

    public string? InstallUrl
    {
        get
        {
            var slug = configuration["GitHub:AppSlug"]?.Trim();
            return string.IsNullOrEmpty(slug) ? null : $"https://github.com/apps/{Uri.EscapeDataString(slug)}/installations/new";
        }
    }

    public async Task<GitHubResult<GitHubRepositoryList>> ListRepositoriesAsync(string userToken, CancellationToken cancel)
    {
        var installations = new List<long>();
        for (var page = 1; page <= MaxListPages; page++)
        {
            var (failure, body) = await SendAsync(HttpMethod.Get, $"user/installations?per_page={PageSize}&page={page}", userToken, cancel);
            if (failure != GitHubFailure.None) return GitHubResult<GitHubRepositoryList>.Fail(failure);
            using (body)
            {
                if (!TryReadArray(body!, "installations", out var items)) return GitHubResult<GitHubRepositoryList>.Fail(GitHubFailure.Unavailable);
                foreach (var item in items)
                {
                    if (!TryReadId(item, out var id)) return GitHubResult<GitHubRepositoryList>.Fail(GitHubFailure.Unavailable);
                    installations.Add(id);
                }
                if (items.Count < PageSize) break;
            }
        }

        var repositories = new List<GitHubRepository>();
        var truncated = false;
        foreach (var installationId in installations)
        {
            for (var page = 1; ; page++)
            {
                if (page > MaxListPages || repositories.Count >= MaxListedRepositories)
                {
                    truncated = true;
                    break;
                }
                var result = await ReadRepositoryPageAsync(userToken, installationId, page, cancel);
                // An installation removed between the two calls is skipped, not an error.
                if (result.Failure == GitHubFailure.NotFound) break;
                if (result.Failure != GitHubFailure.None) return GitHubResult<GitHubRepositoryList>.Fail(result.Failure);
                repositories.AddRange(result.Value!);
                if (result.Value!.Count < PageSize) break;
            }
        }

        repositories.Sort((a, b) => string.Compare($"{a.Owner}/{a.Name}", $"{b.Owner}/{b.Name}", StringComparison.OrdinalIgnoreCase));
        return GitHubResult<GitHubRepositoryList>.Ok(new GitHubRepositoryList(repositories, truncated));
    }

    public async Task<GitHubResult<GitHubRepository>> FindRepositoryAsync(string userToken, long installationId, long repositoryId, CancellationToken cancel)
    {
        for (var page = 1; page <= MaxSearchPages; page++)
        {
            var result = await ReadRepositoryPageAsync(userToken, installationId, page, cancel);
            if (result.Failure != GitHubFailure.None) return GitHubResult<GitHubRepository>.Fail(result.Failure);
            var match = result.Value!.Find(repository => repository.RepositoryId == repositoryId);
            if (match is not null) return GitHubResult<GitHubRepository>.Ok(match);
            if (result.Value.Count < PageSize) break;
        }
        return GitHubResult<GitHubRepository>.Fail(GitHubFailure.NotFound);
    }

    public async Task<GitHubFailure> CheckInstallationAsync(long installationId, CancellationToken cancel) =>
        (await CreateInstallationTokenAsync(installationId, cancel)).Failure;

    public async Task<GitHubResult<GitHubItem>> GetItemAsync(long installationId, long repositoryId, int number, CancellationToken cancel)
    {
        var token = await CreateInstallationTokenAsync(installationId, cancel);
        if (token.Failure != GitHubFailure.None) return GitHubResult<GitHubItem>.Fail(token.Failure);

        // GitHub serves pull requests from the issues endpoint too, marked with "pull_request".
        var (failure, body) = await SendAsync(HttpMethod.Get, $"repositories/{repositoryId}/issues/{number}", token.Value!, cancel);
        if (failure != GitHubFailure.None) return GitHubResult<GitHubItem>.Fail(AsInstallation(failure));
        using (body)
        {
            var root = body!.RootElement;
            if (!TryReadItem(root, number, out var item)) return GitHubResult<GitHubItem>.Fail(GitHubFailure.Unavailable);
            if (!root.TryGetProperty("pull_request", out var marker) || marker.ValueKind != JsonValueKind.Object)
            {
                return GitHubResult<GitHubItem>.Ok(item!);
            }

            var (pullFailure, pull) = await SendAsync(HttpMethod.Get, $"repositories/{repositoryId}/pulls/{number}", token.Value!, cancel);
            if (pullFailure != GitHubFailure.None) return GitHubResult<GitHubItem>.Fail(AsInstallation(pullFailure));
            GitHubItem pullRequest;
            using (pull)
            {
                var details = pull!.RootElement;
                if (details.ValueKind != JsonValueKind.Object ||
                    !details.TryGetProperty("merged", out var merged) || merged.ValueKind is not (JsonValueKind.True or JsonValueKind.False) ||
                    !TryReadCount(details, "commits", out var commitCount) || !TryReadCount(details, "additions", out var additions) ||
                    !TryReadCount(details, "deletions", out var deletions) || !TryReadCount(details, "changed_files", out var changedFiles) ||
                    !details.TryGetProperty("head", out var head) || head.ValueKind != JsonValueKind.Object ||
                    !head.TryGetProperty("sha", out var headSha) || !IsFullSha(headSha.GetStringOrNull()))
                {
                    return GitHubResult<GitHubItem>.Fail(GitHubFailure.Unavailable);
                }
                var mergeSha = merged.GetBoolean() && details.TryGetProperty("merge_commit_sha", out var mergeCommit) ? mergeCommit.GetStringOrNull() : null;
                pullRequest = item! with
                {
                    Kind = "pull_request",
                    State = merged.GetBoolean() ? "merged" : item.State,
                    Sha = headSha.GetString(),
                    MergeSha = IsFullSha(mergeSha) ? mergeSha!.ToLowerInvariant() : null,
                    Changes = new GitHubChanges(additions, deletions, changedFiles, commitCount),
                };
            }

            // The first page is enough to show what changed; CommitCount carries the true total.
            var (listFailure, list) = await SendAsync(
                HttpMethod.Get, $"repositories/{repositoryId}/pulls/{number}/commits?per_page={PageSize}", token.Value!, cancel);
            if (listFailure != GitHubFailure.None) return GitHubResult<GitHubItem>.Fail(AsInstallation(listFailure));
            using (list)
            {
                if (list!.RootElement.ValueKind != JsonValueKind.Array) return GitHubResult<GitHubItem>.Fail(GitHubFailure.Unavailable);
                var commits = new List<GitHubCommit>();
                foreach (var entry in list.RootElement.EnumerateArray())
                {
                    if (!TryReadCommit(entry, out var commit)) return GitHubResult<GitHubItem>.Fail(GitHubFailure.Unavailable);
                    commits.Add(commit!);
                }
                return GitHubResult<GitHubItem>.Ok(pullRequest with { Commits = commits });
            }
        }
    }

    public async Task<GitHubResult<GitHubItem>> GetCommitAsync(long installationId, long repositoryId, string sha, CancellationToken cancel)
    {
        var token = await CreateInstallationTokenAsync(installationId, cancel);
        if (token.Failure != GitHubFailure.None) return GitHubResult<GitHubItem>.Fail(token.Failure);

        var (failure, body) = await SendAsync(HttpMethod.Get, $"repositories/{repositoryId}/commits/{Uri.EscapeDataString(sha)}", token.Value!, cancel);
        if (failure != GitHubFailure.None) return GitHubResult<GitHubItem>.Fail(AsInstallation(failure));
        using (body)
        {
            var root = body!.RootElement;
            if (!TryReadCommit(root, out var commit) || !commit!.Sha.StartsWith(sha, StringComparison.OrdinalIgnoreCase) ||
                !root.TryGetProperty("stats", out var stats) || stats.ValueKind != JsonValueKind.Object ||
                !TryReadCount(stats, "additions", out var additions) || !TryReadCount(stats, "deletions", out var deletions) ||
                !root.TryGetProperty("files", out var files) || files.ValueKind != JsonValueKind.Array)
            {
                return GitHubResult<GitHubItem>.Fail(GitHubFailure.Unavailable);
            }
            return GitHubResult<GitHubItem>.Ok(new GitHubItem(
                "commit", null, commit.Sha, commit.Message, null, commit.Author, commit.Url, commit.Date, commit.Date, null,
                new GitHubChanges(additions, deletions, files.GetArrayLength(), null), null));
        }
    }

    public async Task<GitHubResult<GitHubItem>> GetReleaseAsync(long installationId, long repositoryId, string tag, CancellationToken cancel)
    {
        var token = await CreateInstallationTokenAsync(installationId, cancel);
        if (token.Failure != GitHubFailure.None) return GitHubResult<GitHubItem>.Fail(token.Failure);

        var (failure, body) = await SendAsync(HttpMethod.Get, $"repositories/{repositoryId}/releases/tags/{Uri.EscapeDataString(tag)}", token.Value!, cancel);
        if (failure != GitHubFailure.None) return GitHubResult<GitHubItem>.Fail(AsInstallation(failure));
        GitHubItem release;
        using (body)
        {
            var root = body!.RootElement;
            if (root.ValueKind != JsonValueKind.Object ||
                !root.TryGetProperty("tag_name", out var tagName) || tagName.GetStringOrNull() is not { Length: > 0 } found ||
                !root.TryGetProperty("html_url", out var url) || !IsGitHubLink(url.GetStringOrNull()) ||
                !root.TryGetProperty("prerelease", out var prerelease) || prerelease.ValueKind is not (JsonValueKind.True or JsonValueKind.False) ||
                (ReadDate(root, "published_at") ?? ReadDate(root, "created_at")) is not { } published)
            {
                return GitHubResult<GitHubItem>.Fail(GitHubFailure.Unavailable);
            }
            var name = root.TryGetProperty("name", out var written) ? written.GetStringOrNull()?.Trim() : null;
            if (string.IsNullOrEmpty(name)) name = found;
            if (name.Length > MaxReleaseNameLength) name = name[..MaxReleaseNameLength];
            release = new GitHubItem("release", null, null, name, null, ReadLogin(root, "author"), url.GetString()!, published, published, null, null, null)
            {
                Tag = found,
                Prerelease = prerelease.GetBoolean(),
            };
        }

        // "tags/<name>" names the tag even when a branch has the same name. Slashes in a tag stay slashes.
        var reference = string.Join('/', release.Tag!.Split('/').Select(Uri.EscapeDataString));
        var (commitFailure, commit) = await SendAsync(HttpMethod.Get, $"repositories/{repositoryId}/commits/tags/{reference}", token.Value!, cancel);
        if (commitFailure != GitHubFailure.None) return GitHubResult<GitHubItem>.Fail(AsInstallation(commitFailure));
        using (commit)
        {
            return TryReadCommit(commit!.RootElement, out var tagged)
                ? GitHubResult<GitHubItem>.Ok(release with { Sha = tagged!.Sha })
                : GitHubResult<GitHubItem>.Fail(GitHubFailure.Unavailable);
        }
    }

    public async Task<GitHubResult<bool>> IsAncestorAsync(long installationId, long repositoryId, string ancestorSha, string descendantSha, CancellationToken cancel)
    {
        if (!IsFullSha(ancestorSha) || !IsFullSha(descendantSha)) return GitHubResult<bool>.Ok(false);
        var token = await CreateInstallationTokenAsync(installationId, cancel);
        if (token.Failure != GitHubFailure.None) return GitHubResult<bool>.Fail(token.Failure);

        // The answer is in "status"; one commit per page keeps the rest of the response small.
        var (failure, body) = await SendAsync(
            HttpMethod.Get, $"repositories/{repositoryId}/compare/{ancestorSha}...{descendantSha}?per_page=1", token.Value!, cancel);
        if (failure == GitHubFailure.NotFound) return GitHubResult<bool>.Ok(false);
        if (failure != GitHubFailure.None) return GitHubResult<bool>.Fail(AsInstallation(failure));
        using (body)
        {
            var root = body!.RootElement;
            var status = root.ValueKind == JsonValueKind.Object && root.TryGetProperty("status", out var value) ? value.GetStringOrNull() : null;
            return status switch
            {
                // The descendant is the same commit, or has commits on top of the ancestor and none missing.
                "ahead" or "identical" => GitHubResult<bool>.Ok(true),
                "behind" or "diverged" => GitHubResult<bool>.Ok(false),
                _ => GitHubResult<bool>.Fail(GitHubFailure.Unavailable),
            };
        }
    }

    public async Task<GitHubResult<GitHubChecks>> GetChecksAsync(long installationId, long repositoryId, string sha, CancellationToken cancel)
    {
        if (!IsFullSha(sha)) return GitHubResult<GitHubChecks>.Fail(GitHubFailure.NotFound);
        var token = await CreateInstallationTokenAsync(installationId, cancel);
        if (token.Failure != GitHubFailure.None) return GitHubResult<GitHubChecks>.Fail(token.Failure);

        var items = new List<ReadCheck>();
        var total = 0;
        var readable = false;

        // filter=all lists every run of every check, so a failed run and its re-run are both read;
        // GitHub's default lists only the latest run of each (ADR-063).
        var (runsFailure, runs) = await SendAsync(
            HttpMethod.Get, $"repositories/{repositoryId}/commits/{sha}/check-runs?filter=all&per_page={PageSize}", token.Value!, cancel);
        if (runsFailure is not (GitHubFailure.None or GitHubFailure.NotFound)) return GitHubResult<GitHubChecks>.Fail(AsInstallation(runsFailure));
        if (runsFailure == GitHubFailure.None)
        {
            using (runs)
            {
                var root = runs!.RootElement;
                if (root.ValueKind != JsonValueKind.Object || !TryReadCount(root, "total_count", out var count) ||
                    !root.TryGetProperty("check_runs", out var list) || list.ValueKind != JsonValueKind.Array)
                {
                    return GitHubResult<GitHubChecks>.Fail(GitHubFailure.Unavailable);
                }
                foreach (var entry in list.EnumerateArray())
                {
                    if (!TryReadCheckRun(entry, out var check)) return GitHubResult<GitHubChecks>.Fail(GitHubFailure.Unavailable);
                    items.Add(check!);
                }
                total += Math.Max(count, items.Count);
                readable = true;
            }
        }

        // The list of statuses has every state each context reported, newest first; the combined
        // status has only the latest of each (ADR-063).
        var (statusFailure, status) = await SendAsync(
            HttpMethod.Get, $"repositories/{repositoryId}/commits/{sha}/statuses?per_page={PageSize}", token.Value!, cancel);
        if (statusFailure is not (GitHubFailure.None or GitHubFailure.NotFound)) return GitHubResult<GitHubChecks>.Fail(AsInstallation(statusFailure));
        if (statusFailure == GitHubFailure.None)
        {
            using (status)
            {
                var root = status!.RootElement;
                if (root.ValueKind != JsonValueKind.Array) return GitHubResult<GitHubChecks>.Fail(GitHubFailure.Unavailable);
                var statuses = new List<ReadCheck>();
                foreach (var entry in root.EnumerateArray())
                {
                    if (!TryReadStatus(entry, out var check)) return GitHubResult<GitHubChecks>.Fail(GitHubFailure.Unavailable);
                    statuses.Add(check!);
                }
                // "Pending" is how a context says it started; once it reports again, that pending
                // entry is not a result of its own. Only a context's newest pending entry is kept.
                var kept = statuses
                    .GroupBy(check => check.Check.Name, StringComparer.OrdinalIgnoreCase)
                    .SelectMany(group =>
                    {
                        var newest = group.MaxBy(Order)!;
                        return group.Where(check => check.Check.Result != "running" || ReferenceEquals(check, newest));
                    })
                    .ToList();
                items.AddRange(kept);
                total += kept.Count;
                readable = true;
            }
        }

        // The app may be granted one of the two permissions and not the other; what it can read is shown.
        if (!readable) return GitHubResult<GitHubChecks>.Fail(GitHubFailure.NotFound);

        // Every run but the newest of each check is marked superseded: it is shown as history, and
        // the newest says what the check reports now.
        var newestOfEach = items
            .GroupBy(check => (check.Check.Kind, Name: check.Check.Name.ToUpperInvariant()))
            .Select(group => group.MaxBy(Order)!)
            .ToHashSet(ReferenceEqualityComparer.Instance);
        var ordered = items
            .OrderBy(check => check.Check.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(check => check.Check.Kind, StringComparer.Ordinal)
            .ThenBy(Order)
            .Select(check => check.Check with { Superseded = !newestOfEach.Contains(check) })
            .Take(PageSize)
            .ToList();
        return GitHubResult<GitHubChecks>.Ok(new GitHubChecks(ordered, total));
    }

    // A check as read, with what orders its runs: when it started (or reported) and GitHub's ID.
    private sealed record ReadCheck(GitHubCheck Check, long Id);

    private static (DateTime, long) Order(ReadCheck check) =>
        (check.Check.StartedAt ?? check.Check.CompletedAt ?? DateTime.MinValue, check.Id);

    private static long ReadId(JsonElement entry) =>
        entry.TryGetProperty("id", out var id) && id.ValueKind == JsonValueKind.Number && id.TryGetInt64(out var value) ? value : 0;

    private static bool TryReadCheckRun(JsonElement entry, out ReadCheck? check)
    {
        check = null;
        if (entry.ValueKind != JsonValueKind.Object ||
            !entry.TryGetProperty("name", out var name) || name.ValueKind != JsonValueKind.String ||
            !entry.TryGetProperty("status", out var status) || status.ValueKind != JsonValueKind.String)
        {
            return false;
        }
        var conclusion = entry.TryGetProperty("conclusion", out var value) ? value.GetStringOrNull() : null;
        var result = status.GetString() != "completed" ? "running" : conclusion switch
        {
            "success" => "passed",
            "failure" or "timed_out" or "action_required" => "failed",
            "skipped" => "skipped",
            "cancelled" => "cancelled",
            _ => "neutral",
        };
        check = new ReadCheck(new GitHubCheck(CheckName(name.GetString()!), result, ReadGitHubLink(entry, "html_url"),
            ReadDate(entry, "started_at"), result == "running" ? null : ReadDate(entry, "completed_at"), "check", false), ReadId(entry));
        return true;
    }

    private static bool TryReadStatus(JsonElement entry, out ReadCheck? check)
    {
        check = null;
        if (entry.ValueKind != JsonValueKind.Object ||
            !entry.TryGetProperty("context", out var context) || context.ValueKind != JsonValueKind.String ||
            !entry.TryGetProperty("state", out var state) || state.ValueKind != JsonValueKind.String)
        {
            return false;
        }
        var result = state.GetString() switch
        {
            "success" => "passed",
            "failure" or "error" => "failed",
            "pending" => "running",
            _ => "neutral",
        };
        // A status is posted when it happens, so its time is when it started (pending) or reported.
        var reported = ReadDate(entry, "created_at") ?? ReadDate(entry, "updated_at");
        // Statuses usually point at an outside CI service; only links to GitHub itself are kept.
        check = new ReadCheck(new GitHubCheck(CheckName(context.GetString()!), result, ReadGitHubLink(entry, "target_url"),
            result == "running" ? reported : null, result == "running" ? null : reported, "status", false), ReadId(entry));
        return true;
    }

    private static string CheckName(string name)
    {
        var trimmed = name.Trim();
        if (trimmed.Length == 0) return "(unnamed check)";
        return trimmed.Length > MaxCheckNameLength ? trimmed[..MaxCheckNameLength] : trimmed;
    }

    private static string? ReadGitHubLink(JsonElement entry, string property) =>
        entry.TryGetProperty(property, out var value) && IsGitHubLink(value.GetStringOrNull()) ? value.GetString() : null;

    private static DateTime? ReadDate(JsonElement entry, string property) =>
        entry.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String && value.TryGetDateTime(out var date)
            ? date.ToUniversalTime()
            : null;

    // A short-lived token that lets the API read what the installation was granted.
    private async Task<GitHubResult<string>> CreateInstallationTokenAsync(long installationId, CancellationToken cancel)
    {
        if (installationTokens.TryGetValue(installationId, out var cached)) return GitHubResult<string>.Ok(cached);
        var appToken = CreateAppToken();
        if (appToken is null) return GitHubResult<string>.Fail(GitHubFailure.NotConfigured);

        var (failure, body) = await SendAsync(HttpMethod.Post, $"app/installations/{installationId}/access_tokens", appToken, cancel);
        if (failure == GitHubFailure.TokenRejected)
        {
            logger.LogError("GitHub rejected the GitHub App credentials. Check GitHub:AppId and GitHub:PrivateKey.");
            return GitHubResult<string>.Fail(GitHubFailure.NotConfigured);
        }
        if (failure == GitHubFailure.NotFound) return GitHubResult<string>.Fail(GitHubFailure.NotInstalled);
        if (failure != GitHubFailure.None) return GitHubResult<string>.Fail(failure);
        using (body)
        {
            var root = body!.RootElement;
            if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("token", out var token) ||
                token.GetStringOrNull() is not { Length: > 0 } value)
            {
                return GitHubResult<string>.Fail(GitHubFailure.Unavailable);
            }
            installationTokens[installationId] = value;
            return GitHubResult<string>.Ok(value);
        }
    }

    public async Task<GitHubResult<List<GitHubSearchItem>>> SearchItemsAsync(
        long installationId, string owner, string name, IReadOnlyList<string> words, CancellationToken cancel)
    {
        var token = await CreateInstallationTokenAsync(installationId, cancel);
        if (token.Failure != GitHubFailure.None) return GitHubResult<List<GitHubSearchItem>>.Fail(token.Failure);

        // Each word is quoted, so text such as "repo:other/x" is searched for rather than read as
        // a qualifier that could reach another repository of the installation.
        var terms = string.Join(' ', words.Select(word => word.Replace("\"", "", StringComparison.Ordinal).Trim())
            .Where(word => word.Length > 0).Select(word => $"\"{word}\""));
        if (terms.Length == 0) return GitHubResult<List<GitHubSearchItem>>.Ok([]);
        var query = Uri.EscapeDataString($"{terms} repo:{owner}/{name} in:title");
        return await SearchAsync(token.Value!, owner, name, $"search/issues?q={query}&per_page={MaxSearchResults}", MaxSearchResults, cancel);
    }

    public async Task<GitHubResult<List<GitHubSearchItem>>> ListRecentItemsAsync(long installationId, string owner, string name, CancellationToken cancel)
    {
        var token = await CreateInstallationTokenAsync(installationId, cancel);
        if (token.Failure != GitHubFailure.None) return GitHubResult<List<GitHubSearchItem>>.Fail(token.Failure);
        var query = Uri.EscapeDataString($"repo:{owner}/{name}");
        return await SearchAsync(
            token.Value!, owner, name, $"search/issues?q={query}&sort=updated&order=desc&per_page={MaxRecentItems}", MaxRecentItems, cancel);
    }

    // Reads one page of GitHub's issue search, keeping only items of owner/name.
    private async Task<GitHubResult<List<GitHubSearchItem>>> SearchAsync(
        string token, string owner, string name, string path, int limit, CancellationToken cancel)
    {
        var (failure, body) = await SendAsync(HttpMethod.Get, path, token, cancel);
        // 422: GitHub can't search that repository, for example after a rename. Nothing is found.
        if (failure == GitHubFailure.NotFound) return GitHubResult<List<GitHubSearchItem>>.Ok([]);
        if (failure != GitHubFailure.None) return GitHubResult<List<GitHubSearchItem>>.Fail(AsInstallation(failure));
        using (body)
        {
            var root = body!.RootElement;
            if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("items", out var entries) || entries.ValueKind != JsonValueKind.Array)
            {
                return GitHubResult<List<GitHubSearchItem>>.Fail(GitHubFailure.Unavailable);
            }
            var expected = $"/repos/{owner}/{name}";
            var found = new List<GitHubSearchItem>();
            foreach (var entry in entries.EnumerateArray())
            {
                if (entry.ValueKind != JsonValueKind.Object ||
                    !entry.TryGetProperty("number", out var number) || number.ValueKind != JsonValueKind.Number || !number.TryGetInt32(out var read) || read < 1 ||
                    !entry.TryGetProperty("title", out var title) || title.ValueKind != JsonValueKind.String ||
                    !entry.TryGetProperty("state", out var state) || state.GetStringOrNull() is not ("open" or "closed") ||
                    !entry.TryGetProperty("html_url", out var url) || !IsGitHubLink(url.GetStringOrNull()) ||
                    !entry.TryGetProperty("repository_url", out var repository) || repository.GetStringOrNull() is not { } repositoryUrl)
                {
                    return GitHubResult<List<GitHubSearchItem>>.Fail(GitHubFailure.Unavailable);
                }
                // Only the connected repository, whatever GitHub returns.
                if (!repositoryUrl.EndsWith(expected, StringComparison.OrdinalIgnoreCase)) continue;
                var pull = entry.TryGetProperty("pull_request", out var marker) && marker.ValueKind == JsonValueKind.Object;
                var merged = pull && marker.TryGetProperty("merged_at", out var mergedAt) && mergedAt.ValueKind == JsonValueKind.String;
                DateTimeOffset? updated = entry.TryGetProperty("updated_at", out var updatedAt) && updatedAt.ValueKind == JsonValueKind.String &&
                    updatedAt.TryGetDateTimeOffset(out var when) ? when.ToUniversalTime() : null;
                found.Add(new GitHubSearchItem(read, pull ? "pull_request" : "issue", title.GetString()!,
                    merged ? "merged" : state.GetString()!, ReadLogin(entry, "user"), url.GetString()!, updated));
                if (found.Count == limit) break;
            }
            return GitHubResult<List<GitHubSearchItem>>.Ok(found);
        }
    }

    public async Task<GitHubResult<GitHubMentions>> ListMentionsAsync(
        long installationId, long repositoryId, string owner, string name, int issueNumber, CancellationToken cancel)
    {
        var token = await CreateInstallationTokenAsync(installationId, cancel);
        if (token.Failure != GitHubFailure.None) return GitHubResult<GitHubMentions>.Fail(token.Failure);

        var expected = $"/repos/{owner}/{name}";
        var found = new Dictionary<int, GitHubMention>();
        for (var page = 1; page <= MaxListPages; page++)
        {
            var (failure, body) = await SendAsync(
                HttpMethod.Get, $"repositories/{repositoryId}/issues/{issueNumber}/timeline?per_page={PageSize}&page={page}", token.Value!, cancel);
            if (failure != GitHubFailure.None) return GitHubResult<GitHubMentions>.Fail(AsInstallation(failure));
            using (body)
            {
                var root = body!.RootElement;
                if (root.ValueKind != JsonValueKind.Array) return GitHubResult<GitHubMentions>.Fail(GitHubFailure.Unavailable);
                foreach (var entry in root.EnumerateArray())
                {
                    if (entry.ValueKind != JsonValueKind.Object || !entry.TryGetProperty("event", out var kind) || kind.GetStringOrNull() != "cross-referenced" ||
                        !entry.TryGetProperty("source", out var source) || source.ValueKind != JsonValueKind.Object ||
                        !source.TryGetProperty("issue", out var item) || item.ValueKind != JsonValueKind.Object ||
                        !item.TryGetProperty("pull_request", out var marker) || marker.ValueKind != JsonValueKind.Object)
                    {
                        continue;
                    }
                    if (!item.TryGetProperty("number", out var number) || number.ValueKind != JsonValueKind.Number || !number.TryGetInt32(out var read) || read < 1 ||
                        !item.TryGetProperty("title", out var title) || title.ValueKind != JsonValueKind.String ||
                        !item.TryGetProperty("state", out var state) || state.GetStringOrNull() is not ("open" or "closed") ||
                        !item.TryGetProperty("html_url", out var url) || !IsGitHubLink(url.GetStringOrNull()) ||
                        !item.TryGetProperty("repository_url", out var repository) || repository.GetStringOrNull() is not { } repositoryUrl)
                    {
                        return GitHubResult<GitHubMentions>.Fail(GitHubFailure.Unavailable);
                    }
                    // Pull requests of other repositories can mention the issue too; only this one's count.
                    if (!repositoryUrl.EndsWith(expected, StringComparison.OrdinalIgnoreCase)) continue;
                    var merged = marker.TryGetProperty("merged_at", out var mergedAt) && mergedAt.ValueKind == JsonValueKind.String;
                    var text = item.TryGetProperty("body", out var description) ? description.GetStringOrNull() ?? "" : "";
                    found[read] = new GitHubMention(read, title.GetString()!, merged ? "merged" : state.GetString()!, ReadLogin(item, "user"), url.GetString()!, text);
                }
                if (root.GetArrayLength() < PageSize) return GitHubResult<GitHubMentions>.Ok(new([.. found.Values], false));
            }
        }
        return GitHubResult<GitHubMentions>.Ok(new([.. found.Values], true));
    }

    // An installation token GitHub just issued and then rejects is GitHub's problem, not the user's.
    private static GitHubFailure AsInstallation(GitHubFailure failure) =>
        failure == GitHubFailure.TokenRejected ? GitHubFailure.Unavailable : failure;

    private static bool TryReadItem(JsonElement root, int number, out GitHubItem? item)
    {
        item = null;
        if (root.ValueKind != JsonValueKind.Object ||
            !root.TryGetProperty("number", out var found) || found.ValueKind != JsonValueKind.Number || !found.TryGetInt32(out var read) || read != number ||
            !root.TryGetProperty("title", out var title) || title.ValueKind != JsonValueKind.String ||
            !root.TryGetProperty("state", out var state) || state.GetStringOrNull() is not ("open" or "closed") ||
            !root.TryGetProperty("html_url", out var url) || !IsGitHubLink(url.GetStringOrNull()) ||
            !root.TryGetProperty("created_at", out var created) || created.ValueKind != JsonValueKind.String || !created.TryGetDateTime(out var createdAt) ||
            !root.TryGetProperty("updated_at", out var updated) || updated.ValueKind != JsonValueKind.String || !updated.TryGetDateTime(out var updatedAt))
        {
            return false;
        }
        DateTime? closedAt = null;
        if (root.TryGetProperty("closed_at", out var closed) && closed.ValueKind == JsonValueKind.String)
        {
            if (!closed.TryGetDateTime(out var value)) return false;
            closedAt = value.ToUniversalTime();
        }
        item = new GitHubItem("issue", number, null, title.GetString()!, state.GetString()!, ReadLogin(root, "user"), url.GetString()!,
            createdAt.ToUniversalTime(), updatedAt.ToUniversalTime(), closedAt, null, null);
        return true;
    }

    // Reads a commit from either the commit or the pull-request-commits response.
    private static bool TryReadCommit(JsonElement root, out GitHubCommit? commit)
    {
        commit = null;
        if (root.ValueKind != JsonValueKind.Object ||
            !root.TryGetProperty("sha", out var sha) || !IsFullSha(sha.GetStringOrNull()) ||
            !root.TryGetProperty("html_url", out var url) || !IsGitHubLink(url.GetStringOrNull()) ||
            !root.TryGetProperty("commit", out var detail) || detail.ValueKind != JsonValueKind.Object ||
            !detail.TryGetProperty("message", out var message) || message.ValueKind != JsonValueKind.String ||
            !detail.TryGetProperty("author", out var author) || author.ValueKind != JsonValueKind.Object ||
            !author.TryGetProperty("date", out var date) || date.ValueKind != JsonValueKind.String || !date.TryGetDateTime(out var committed))
        {
            return false;
        }
        var firstLine = message.GetString()!.Split('\n', 2)[0].Trim();
        if (firstLine.Length > MaxCommitMessageLength) firstLine = firstLine[..MaxCommitMessageLength];
        // The GitHub account when the commit email matches one, otherwise the name written in the commit.
        var name = ReadLogin(root, "author") ?? (author.TryGetProperty("name", out var written) ? written.GetStringOrNull() : null);
        commit = new GitHubCommit(sha.GetString()!.ToLowerInvariant(), firstLine.Length == 0 ? "(no message)" : firstLine, name, committed.ToUniversalTime(), url.GetString()!);
        return true;
    }

    // Deleted GitHub accounts leave items without a user.
    private static string? ReadLogin(JsonElement root, string property) =>
        root.TryGetProperty(property, out var user) && user.ValueKind == JsonValueKind.Object && user.TryGetProperty("login", out var login)
            ? login.GetStringOrNull()
            : null;

    private static bool TryReadCount(JsonElement root, string property, out int count)
    {
        count = 0;
        return root.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out count) && count >= 0;
    }

    private static bool IsGitHubLink(string? value) => value?.StartsWith("https://github.com/", StringComparison.Ordinal) == true;

    private static bool IsFullSha(string? value) => value is { Length: 40 } && value.All(Uri.IsHexDigit);

    private async Task<GitHubResult<List<GitHubRepository>>> ReadRepositoryPageAsync(string userToken, long installationId, int page, CancellationToken cancel)
    {
        var (failure, body) = await SendAsync(
            HttpMethod.Get, $"user/installations/{installationId}/repositories?per_page={PageSize}&page={page}", userToken, cancel);
        if (failure != GitHubFailure.None) return GitHubResult<List<GitHubRepository>>.Fail(failure);
        using (body)
        {
            if (!TryReadArray(body!, "repositories", out var items)) return GitHubResult<List<GitHubRepository>>.Fail(GitHubFailure.Unavailable);
            var repositories = new List<GitHubRepository>(items.Count);
            foreach (var item in items)
            {
                if (!TryReadId(item, out var id) ||
                    !item.TryGetProperty("name", out var name) || name.ValueKind != JsonValueKind.String ||
                    !item.TryGetProperty("private", out var isPrivate) || isPrivate.ValueKind is not (JsonValueKind.True or JsonValueKind.False) ||
                    !item.TryGetProperty("owner", out var owner) || owner.ValueKind != JsonValueKind.Object ||
                    !owner.TryGetProperty("login", out var login) || login.ValueKind != JsonValueKind.String)
                {
                    return GitHubResult<List<GitHubRepository>>.Fail(GitHubFailure.Unavailable);
                }
                repositories.Add(new GitHubRepository(installationId, id, login.GetString()!, name.GetString()!, isPrivate.GetBoolean()));
            }
            return GitHubResult<List<GitHubRepository>>.Ok(repositories);
        }
    }

    // Sends one request. The body is returned only on success and must be disposed by the caller.
    private Task<(GitHubFailure Failure, JsonDocument? Body)> SendAsync(HttpMethod method, string path, string bearer, CancellationToken cancel) =>
        SendAsync(method, path, bearer, null, cancel);

    // Sends `body` as JSON when given. A success with no content, such as 204, has no body.
    private async Task<(GitHubFailure Failure, JsonDocument? Body)> SendAsync(
        HttpMethod method, string path, string bearer, object? body, CancellationToken cancel)
    {
        var (failure, document, _) = await SendPageAsync(method, path, bearer, body, cancel);
        return (failure, document);
    }

    // As SendAsync, also returning the `cursor` of the Link header's next page, for the lists
    // GitHub pages with a cursor rather than page numbers. Null when there is no next page.
    private async Task<(GitHubFailure Failure, JsonDocument? Body, string? NextCursor)> SendPageAsync(
        HttpMethod method, string path, string bearer, object? body, CancellationToken cancel)
    {
        var baseAddress = ReadBaseAddress();
        if (baseAddress is null) return (GitHubFailure.NotConfigured, null, null);
        try
        {
            using var request = new HttpRequestMessage(method, new Uri(baseAddress, path));
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
            if (body is not null) request.Content = JsonContent.Create(body);
            using var response = await http.SendAsync(request, cancel);
            if (response.StatusCode == HttpStatusCode.Unauthorized) return (GitHubFailure.TokenRejected, null, null);
            if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Forbidden or HttpStatusCode.UnprocessableEntity)
            {
                // A 403 with no remaining quota (the primary limit) or with retry-after (a
                // secondary limit) is rate limiting, not a missing resource.
                var exhausted = response.Headers.TryGetValues("x-ratelimit-remaining", out var remaining) && remaining.FirstOrDefault() == "0";
                var limited = exhausted || (response.StatusCode == HttpStatusCode.Forbidden && response.Headers.RetryAfter is not null);
                if (limited) logger.LogWarning("GitHub rate limited {Method} {Path}.", method, path.Split('?')[0]);
                return (limited ? GitHubFailure.Unavailable : GitHubFailure.NotFound, null, null);
            }
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("GitHub answered {Status} for {Method} {Path}.", (int)response.StatusCode, method, path.Split('?')[0]);
                return (GitHubFailure.Unavailable, null, null);
            }
            // 202 Accepted (a redelivery) carries nothing the API reads.
            if (response.StatusCode is HttpStatusCode.NoContent or HttpStatusCode.Accepted) return (GitHubFailure.None, null, null);
            var next = response.Headers.TryGetValues("Link", out var links) ? NextCursor(string.Join(',', links)) : null;
            await using var stream = await response.Content.ReadAsStreamAsync(cancel);
            return (GitHubFailure.None, await JsonDocument.ParseAsync(stream, cancellationToken: cancel), next);
        }
        catch (Exception error) when (error is HttpRequestException or JsonException || (error is TaskCanceledException && !cancel.IsCancellationRequested))
        {
            logger.LogWarning("GitHub request failed for {Method} {Path}: {Reason}", method, path.Split('?')[0], error.GetType().Name);
            return (GitHubFailure.Unavailable, null, null);
        }
    }

    // The `cursor` query value of the rel="next" link in a Link header, or null.
    private static string? NextCursor(string header)
    {
        foreach (var part in header.Split(','))
        {
            var pieces = part.Split(';');
            if (pieces.Length < 2 || !pieces.Skip(1).Any(piece => piece.Trim() == "rel=\"next\"")) continue;
            var target = pieces[0].Trim().TrimStart('<').TrimEnd('>');
            if (!Uri.TryCreate(target, UriKind.Absolute, out var uri)) return null;
            foreach (var pair in uri.Query.TrimStart('?').Split('&'))
            {
                var equals = pair.IndexOf('=');
                if (equals > 0 && pair[..equals] == "cursor") return Uri.UnescapeDataString(pair[(equals + 1)..]);
            }
        }
        return null;
    }

    public async Task<GitHubResult<List<GitHubWebhookDelivery>>> ListWebhookDeliveriesAsync(DateTime since, CancellationToken cancel)
    {
        var appToken = CreateAppToken();
        if (appToken is null) return GitHubResult<List<GitHubWebhookDelivery>>.Fail(GitHubFailure.NotConfigured);
        var found = new List<GitHubWebhookDelivery>();
        string? cursor = null;
        for (var page = 0; page < MaxDeliveryPages; page++)
        {
            var path = $"app/hook/deliveries?per_page={PageSize}" + (cursor is null ? "" : $"&cursor={Uri.EscapeDataString(cursor)}");
            var (failure, body, next) = await SendPageAsync(HttpMethod.Get, path, appToken, null, cancel);
            if (failure == GitHubFailure.TokenRejected) return GitHubResult<List<GitHubWebhookDelivery>>.Fail(GitHubFailure.NotConfigured);
            if (failure != GitHubFailure.None) return GitHubResult<List<GitHubWebhookDelivery>>.Fail(failure);
            var reachedOlder = false;
            using (body)
            {
                var root = body!.RootElement;
                if (root.ValueKind != JsonValueKind.Array) return GitHubResult<List<GitHubWebhookDelivery>>.Fail(GitHubFailure.Unavailable);
                foreach (var entry in root.EnumerateArray())
                {
                    // An entry of an unexpected shape is skipped, so it is never redelivered.
                    if (entry.ValueKind != JsonValueKind.Object ||
                        !entry.TryGetProperty("id", out var id) || id.ValueKind != JsonValueKind.Number || !id.TryGetInt64(out var deliveryId) ||
                        !entry.TryGetProperty("guid", out var guid) || guid.GetStringOrNull() is not { Length: > 0 and <= MaxDeliveryGuidLength } value ||
                        ReadDate(entry, "delivered_at") is not { } deliveredAt ||
                        !entry.TryGetProperty("status_code", out var code) || code.ValueKind != JsonValueKind.Number || !code.TryGetInt32(out var status))
                    {
                        continue;
                    }
                    if (deliveredAt < since)
                    {
                        reachedOlder = true;
                        continue;
                    }
                    found.Add(new GitHubWebhookDelivery(deliveryId, value, deliveredAt, status));
                }
            }
            if (reachedOlder || next is null) break;
            cursor = next;
        }
        return GitHubResult<List<GitHubWebhookDelivery>>.Ok(found);
    }

    public async Task<GitHubFailure> RedeliverWebhookAsync(long deliveryId, CancellationToken cancel)
    {
        var appToken = CreateAppToken();
        if (appToken is null) return GitHubFailure.NotConfigured;
        var (failure, body) = await SendAsync(HttpMethod.Post, $"app/hook/deliveries/{deliveryId}/attempts", appToken, cancel);
        body?.Dispose();
        return failure == GitHubFailure.TokenRejected ? GitHubFailure.NotConfigured : failure;
    }

    public async Task<GitHubResult<GitHubWorkflow>> GetWorkflowAsync(long installationId, long repositoryId, string workflow, CancellationToken cancel)
    {
        var token = await CreateInstallationTokenAsync(installationId, cancel);
        if (token.Failure != GitHubFailure.None) return GitHubResult<GitHubWorkflow>.Fail(token.Failure);
        var (failure, body) = await SendAsync(HttpMethod.Get,
            $"repositories/{repositoryId}/actions/workflows/{Uri.EscapeDataString(workflow)}", token.Value!, cancel);
        if (failure != GitHubFailure.None) return GitHubResult<GitHubWorkflow>.Fail(AsInstallation(failure));
        using (body)
        {
            var root = body!.RootElement;
            if (root.ValueKind != JsonValueKind.Object || root.GetPropertyOrDefault("name").GetStringOrNull() is not { } name ||
                root.GetPropertyOrDefault("path").GetStringOrNull() is not { } path || root.GetPropertyOrDefault("state").GetStringOrNull() is not { } state)
            {
                return GitHubResult<GitHubWorkflow>.Fail(GitHubFailure.Unavailable);
            }
            return GitHubResult<GitHubWorkflow>.Ok(new GitHubWorkflow(name, path, state == "active"));
        }
    }

    public async Task<GitHubResult<bool>> DispatchWorkflowAsync(
        long installationId, long repositoryId, string workflow, string branch, string runName, CancellationToken cancel)
    {
        var token = await CreateInstallationTokenAsync(installationId, cancel);
        if (token.Failure != GitHubFailure.None) return GitHubResult<bool>.Fail(token.Failure);
        var (failure, body) = await SendAsync(HttpMethod.Post,
            $"repositories/{repositoryId}/actions/workflows/{Uri.EscapeDataString(workflow)}/dispatches", token.Value!,
            new { @ref = branch, inputs = new Dictionary<string, string> { ["specthread_run"] = runName } }, cancel);
        body?.Dispose();
        return failure == GitHubFailure.None ? GitHubResult<bool>.Ok(true) : GitHubResult<bool>.Fail(AsInstallation(failure));
    }

    public async Task<GitHubResult<GitHubWorkflowRun?>> FindWorkflowRunAsync(
        long installationId, long repositoryId, string workflow, string runName, DateTime createdSince, CancellationToken cancel)
    {
        var token = await CreateInstallationTokenAsync(installationId, cancel);
        if (token.Failure != GitHubFailure.None) return GitHubResult<GitHubWorkflowRun?>.Fail(token.Failure);
        // Only runs created since the dispatch can be this one, and GitHub lists 100 per page, so
        // a busy workflow is read page by page until a short page or the page limit.
        var created = Uri.EscapeDataString($">={createdSince.ToUniversalTime():yyyy-MM-ddTHH:mm:ssZ}");
        GitHubWorkflowRun? found = null;
        for (var page = 1; page <= MaxListPages; page++)
        {
            var (failure, body) = await SendAsync(HttpMethod.Get,
                $"repositories/{repositoryId}/actions/workflows/{Uri.EscapeDataString(workflow)}/runs?event=workflow_dispatch&created={created}&per_page={PageSize}&page={page}",
                token.Value!, cancel);
            if (failure != GitHubFailure.None) return GitHubResult<GitHubWorkflowRun?>.Fail(AsInstallation(failure));
            using (body)
            {
                var root = body!.RootElement;
                if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("workflow_runs", out var runs) || runs.ValueKind != JsonValueKind.Array)
                {
                    return GitHubResult<GitHubWorkflowRun?>.Fail(GitHubFailure.Unavailable);
                }
                foreach (var run in runs.EnumerateArray())
                {
                    var title = run.GetPropertyOrDefault("display_title").GetStringOrNull() ?? run.GetPropertyOrDefault("name").GetStringOrNull();
                    if (title is null || !title.Contains(runName, StringComparison.Ordinal)) continue;
                    if (!run.TryGetProperty("id", out var id) || !id.TryGetInt64(out var runId) ||
                        run.GetPropertyOrDefault("status").GetStringOrNull() is not { } status ||
                        ReadGitHubLink(run, "html_url") is not { } url)
                    {
                        return GitHubResult<GitHubWorkflowRun?>.Fail(GitHubFailure.Unavailable);
                    }
                    var conclusion = run.GetPropertyOrDefault("conclusion").GetStringOrNull();
                    var result = status != "completed" ? "running" : conclusion switch
                    {
                        "success" => "passed",
                        "failure" or "timed_out" or "action_required" or "startup_failure" => "failed",
                        "cancelled" => "cancelled",
                        "skipped" => "skipped",
                        _ => "neutral",
                    };
                    var candidate = new GitHubWorkflowRun(runId, result, url, ReadDate(run, "run_started_at"),
                        result == "running" ? null : ReadDate(run, "updated_at"));
                    if (found is null || candidate.Id > found.Id) found = candidate;
                }
                if (runs.GetArrayLength() < PageSize) break;
            }
        }
        return GitHubResult<GitHubWorkflowRun?>.Ok(found);
    }

    // Accepts HTTPS, or HTTP on loopback so tests can stand in for GitHub.
    private Uri? ReadBaseAddress()
    {
        var value = configuration["GitHub:ApiBaseUrl"];
        if (string.IsNullOrWhiteSpace(value)) return new Uri("https://api.github.com/");
        if (!Uri.TryCreate(value.Trim().TrimEnd('/') + "/", UriKind.Absolute, out var uri) ||
            !(uri.Scheme == Uri.UriSchemeHttps || (uri.Scheme == Uri.UriSchemeHttp && uri.IsLoopback)))
        {
            logger.LogError("GitHub:ApiBaseUrl must be an HTTPS URL, or HTTP on loopback.");
            return null;
        }
        return uri;
    }

    // A short-lived token that identifies the API as the GitHub App, or null when the app is not configured.
    private string? CreateAppToken()
    {
        var appId = configuration["GitHub:AppId"]?.Trim();
        var privateKey = configuration["GitHub:PrivateKey"];
        if (string.IsNullOrEmpty(appId) || string.IsNullOrWhiteSpace(privateKey)) return null;
        try
        {
            using var rsa = RSA.Create();
            // Hosting platforms often store the key on one line with literal \n.
            rsa.ImportFromPem(privateKey.Replace("\\n", "\n"));
            // No caching: the cached signer would outlive this RSA instance.
            var key = new RsaSecurityKey(rsa) { CryptoProviderFactory = new CryptoProviderFactory { CacheSignatureProviders = false } };
            var now = DateTime.UtcNow;
            return new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
            {
                Issuer = appId,
                IssuedAt = now.AddSeconds(-60),
                NotBefore = now.AddSeconds(-60),
                Expires = now.AddMinutes(9),
                SigningCredentials = new SigningCredentials(key, SecurityAlgorithms.RsaSha256),
            });
        }
        catch (Exception error) when (error is ArgumentException or CryptographicException)
        {
            logger.LogError("GitHub:PrivateKey could not be read as a PEM RSA key ({Reason}).", error.GetType().Name);
            return null;
        }
    }

    private static bool TryReadArray(JsonDocument body, string property, out List<JsonElement> items)
    {
        items = [];
        if (body.RootElement.ValueKind != JsonValueKind.Object ||
            !body.RootElement.TryGetProperty(property, out var array) || array.ValueKind != JsonValueKind.Array)
        {
            return false;
        }
        items = [.. array.EnumerateArray()];
        return items.TrueForAll(item => item.ValueKind == JsonValueKind.Object);
    }

    private static bool TryReadId(JsonElement item, out long id)
    {
        id = 0;
        return item.TryGetProperty("id", out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out id) && id > 0;
    }
}

internal static class JsonElementExtensions
{
    public static string? GetStringOrNull(this JsonElement element) =>
        element.ValueKind == JsonValueKind.String ? element.GetString() : null;

    // The property's value, or an undefined element when the object has none.
    public static JsonElement GetPropertyOrDefault(this JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) ? value : default;
}
