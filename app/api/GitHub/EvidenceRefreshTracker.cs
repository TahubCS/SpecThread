using SpecThread.Api.Data;

namespace SpecThread.Api.GitHub;

// What the background refreshes of a requirement's links are doing (ADR-096), kept in this process.
// A requirement is updating from when a member asks for a refresh until a refresh that started after
// that request finishes; a refresh already running when the request came in doesn't count, since it
// may have read GitHub before the change the member wants to see. The last outcome is kept for an
// hour. A restart forgets everything: nothing is updating afterwards, and the member asks again.
internal sealed class EvidenceRefreshTracker
{
    private static readonly TimeSpan KeepFinished = TimeSpan.FromHours(1);
    private readonly Dictionary<Guid, Entry> entries = [];
    private readonly Lock gate = new();

    internal sealed record Entry(DateTime? RequestedAt, DateTime? FinishedAt, int? ProblemStatus, string? ProblemDetail);

    // Marks a refresh requested now and returns what was there before, for Restore.
    public Entry? Request(Guid requirementId)
    {
        lock (gate)
        {
            Prune();
            var previous = entries.GetValueOrDefault(requirementId);
            entries[requirementId] = (previous ?? new Entry(null, null, null, null)) with { RequestedAt = Clock.UtcNow() };
            return previous;
        }
    }

    // Undoes Request when the refresh couldn't be queued.
    public void Restore(Guid requirementId, Entry? previous)
    {
        lock (gate)
        {
            if (previous is null) entries.Remove(requirementId);
            else entries[requirementId] = previous;
        }
    }

    // Records how a refresh that started at `startedAt` ended. A problem is the status and detail the
    // synchronous refresh would have answered; both null when it was saved.
    public void Finished(Guid requirementId, DateTime startedAt, int? problemStatus, string? problemDetail)
    {
        lock (gate)
        {
            var current = entries.GetValueOrDefault(requirementId) ?? new Entry(null, null, null, null);
            var stillWanted = current.RequestedAt is { } requested && requested > startedAt ? current.RequestedAt : null;
            entries[requirementId] = new Entry(stillWanted, Clock.UtcNow(), problemStatus, problemDetail);
        }
    }

    public EvidenceRefreshStatus StatusOf(Guid requirementId)
    {
        lock (gate)
        {
            var entry = entries.GetValueOrDefault(requirementId);
            var problem = entry?.ProblemStatus is { } status ? new EvidenceRefreshProblem(status, entry.ProblemDetail) : null;
            return new EvidenceRefreshStatus(entry?.RequestedAt is not null, entry?.FinishedAt, problem);
        }
    }

    private void Prune()
    {
        var before = Clock.UtcNow() - KeepFinished;
        foreach (var id in entries.Where(pair => pair.Value.RequestedAt is null && pair.Value.FinishedAt < before).Select(pair => pair.Key).ToList())
        {
            entries.Remove(id);
        }
    }
}

// Updating is true while a refresh the member asked for hasn't finished. FinishedAt and Problem
// describe the last refresh that finished, from a request or a webhook delivery; Problem is null
// when it was saved.
internal sealed record EvidenceRefreshStatus(bool Updating, DateTime? FinishedAt, EvidenceRefreshProblem? Problem);

internal sealed record EvidenceRefreshProblem(int Status, string? Detail);
