using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using SpecThread.Api.Data;
using SpecThread.Api.Projects;

namespace SpecThread.Api.Preferences;

// A user's own notification settings (US-39, ADR-080). Only the caller reads or writes their own.
// Until the first save, reads answer the default: comment emails on.
internal static class NotificationEndpoints
{
    public static void MapNotificationEndpoints(this IEndpointRouteBuilder app)
    {
        var settings = app.MapGroup("/me/notification-settings").WithTags("Preferences").WithMetadata(ProjectEndpoints.Unauthorized);
        settings.MapGet("/", Get).WithName("GetNotificationSettings");
        settings.MapPut("/", Save).WithName("SaveNotificationSettings").ProducesProblem(StatusCodes.Status403Forbidden);
    }

    private static async Task<Ok<NotificationSettingsResponse>> Get(ClaimsPrincipal user, SpecThreadDbContext db, CancellationToken cancel)
    {
        var userId = user.CallerId();
        var saved = await db.NotificationSettings.AsNoTracking().SingleOrDefaultAsync(s => s.UserId == userId, cancel);
        return TypedResults.Ok(saved is null ? new NotificationSettingsResponse(true, null) : new NotificationSettingsResponse(saved.CommentEmails, saved.UpdatedAt));
    }

    private static async Task<Results<Ok<NotificationSettingsResponse>, ValidationProblem, ProblemHttpResult>> Save(
        SaveNotificationSettingsRequest request, ClaimsPrincipal user, SpecThreadDbContext db, CancellationToken cancel)
    {
        var userId = user.CallerId();
        if (request.CommentEmails is not { } commentEmails)
            return TypedResults.ValidationProblem(new Dictionary<string, string[]> { ["commentEmails"] = ["Choose whether to get comment emails."] });
        if (!await db.Set<AuthUser>().AnyAsync(u => u.Id == userId, cancel))
            return TypedResults.Problem("The signed-in user has no account record.", statusCode: StatusCodes.Status403Forbidden);

        // One statement, so two first saves at once can't both insert.
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO public.notification_settings (user_id, comment_emails, updated_at)
            VALUES ({userId}, {commentEmails}, now())
            ON CONFLICT (user_id) DO UPDATE SET comment_emails = EXCLUDED.comment_emails, updated_at = EXCLUDED.updated_at
            """, cancel);
        var saved = await db.NotificationSettings.AsNoTracking().SingleAsync(s => s.UserId == userId, cancel);
        return TypedResults.Ok(new NotificationSettingsResponse(saved.CommentEmails, saved.UpdatedAt));
    }

    // Whether a member gets comment emails: on unless they saved it off. Used by the members list,
    // which the web app reads to choose who is emailed about a comment (ADR-059).
    internal static IQueryable<string> CommentEmailOptOuts(SpecThreadDbContext db) =>
        db.NotificationSettings.Where(s => !s.CommentEmails).Select(s => s.UserId);
}

internal sealed record NotificationSettingsResponse(bool CommentEmails, DateTime? UpdatedAt);

internal sealed record SaveNotificationSettingsRequest(bool? CommentEmails);
