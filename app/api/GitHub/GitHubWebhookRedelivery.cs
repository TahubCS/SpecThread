using SpecThread.Api.Data;

namespace SpecThread.Api.GitHub;

// Asks GitHub to send again the app webhook deliveries that failed (ADR-093). GitHub never
// redelivers on its own: a delivery that timed out (it waits 10 seconds, longer than a cold start
// can take) or that arrived while the API was down or restarting is otherwise lost until someone
// presses Refresh. GitHub keeps deliveries for three days and lets the app redeliver them.
//
// At startup and every 15 minutes, this lists the deliveries of the last three days and, for each
// delivery (one GUID, however many attempts) with no successful attempt whose newest attempt got no
// answer, timed out, or failed on the server (0, 408, 429, or 5xx), asks GitHub once to send it
// again. A delivery the API refused on purpose (401, 413, 400) is never sent again. The redelivery
// reaches POST /github/webhooks like any delivery, signed and checked the same way. It only runs
// when GitHub:WebhookSecret is set, since without it every delivery is refused anyway.
internal sealed class GitHubWebhookRedelivery(IConfiguration configuration, IServiceScopeFactory scopes, ILogger<GitHubWebhookRedelivery> logger)
    : BackgroundService
{
    private static readonly TimeSpan Every = TimeSpan.FromMinutes(15);
    // GitHub lets an app redeliver deliveries from the past three days.
    private static readonly TimeSpan Window = TimeSpan.FromDays(3);
    // A bound per sweep, so a long outage doesn't turn into a burst of hundreds of refreshes.
    private const int MaxPerSweep = 50;

    // Deliveries this process asked GitHub to send again, by GUID, with when it asked. Each is asked
    // at most once per process; entries older than the window are forgotten.
    private readonly Dictionary<string, DateTime> asked = new(StringComparer.Ordinal);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (string.IsNullOrWhiteSpace(configuration["GitHub:WebhookSecret"])) return;
        using var timer = new PeriodicTimer(Every);
        try
        {
            do
            {
                try
                {
                    await SweepAsync(stoppingToken);
                }
                catch (Exception error) when (error is not OperationCanceledException)
                {
                    logger.LogWarning("The webhook redelivery sweep failed with {Error}.", error.GetType().Name);
                }
            }
            while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Shutting down.
        }
    }

    private async Task SweepAsync(CancellationToken cancel)
    {
        var now = Clock.UtcNow();
        foreach (var old in asked.Where(pair => now - pair.Value > Window).Select(pair => pair.Key).ToList()) asked.Remove(old);

        await using var scope = scopes.CreateAsyncScope();
        var github = scope.ServiceProvider.GetRequiredService<IGitHubClient>();
        var listed = await github.ListWebhookDeliveriesAsync(now - Window, cancel);
        // Without the GitHub App's credentials nothing can be listed; that is reported elsewhere.
        if (listed.Failure == GitHubFailure.NotConfigured) return;
        if (listed.Failure != GitHubFailure.None)
        {
            logger.LogWarning("Listing GitHub webhook deliveries failed: {Failure}.", listed.Failure);
            return;
        }

        var failed = listed.Value!
            .GroupBy(delivery => delivery.Guid, StringComparer.Ordinal)
            .Where(attempts => !attempts.Any(attempt => attempt.StatusCode is >= 200 and < 300))
            .Select(attempts => attempts.OrderByDescending(attempt => attempt.DeliveredAt).ThenByDescending(attempt => attempt.Id).First())
            .Where(newest => IsWorthRetrying(newest.StatusCode) && !asked.ContainsKey(newest.Guid))
            .OrderBy(newest => newest.DeliveredAt)
            .Take(MaxPerSweep)
            .ToList();
        var redelivered = 0;
        foreach (var delivery in failed)
        {
            var failure = await github.RedeliverWebhookAsync(delivery.Id, cancel);
            if (failure != GitHubFailure.None)
            {
                logger.LogWarning("Asking GitHub to redeliver a webhook delivery failed: {Failure}.", failure);
                continue;
            }
            asked[delivery.Guid] = now;
            redelivered++;
        }
        if (redelivered > 0) logger.LogInformation("Asked GitHub to redeliver {Count} failed webhook deliveries.", redelivered);
    }

    // No answer (0), a timeout, rate limiting, or a server error may pass on another try; a refusal
    // such as a bad signature (401), a body too large (413), or one that isn't JSON (400) won't.
    internal static bool IsWorthRetrying(int statusCode) => statusCode is 0 or 408 or 429 or >= 500;
}
