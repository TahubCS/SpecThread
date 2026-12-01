using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using SpecThread.Api.Data;
using SpecThread.Api.Projects;

namespace SpecThread.Api.Preferences;

internal static class PersonalDataEndpoints
{
    public static void MapPersonalDataEndpoints(this IEndpointRouteBuilder app) =>
        app.MapGet("/me/data", Get).WithTags("Preferences").WithName("GetPersonalData")
            .WithMetadata(ProjectEndpoints.Unauthorized).Produces(StatusCodes.Status404NotFound);

    private static async Task<IResult> Get(ClaimsPrincipal user, HttpContext context, SpecThreadDbContext db, CancellationToken cancel)
    {
        context.Response.Headers.CacheControl = "private, no-store";
        var caller = user.CallerId();
        // Project each category explicitly. Authentication and review entities also hold fields
        // that cannot be disclosed, including provider credentials and snapshots of shared evidence.
        var profile = await db.Set<AuthUser>().Where(row => row.Id == caller)
            .Select(row => new { row.Id, row.Name, row.Email, row.EmailVerified, row.CreatedAt, row.UpdatedAt })
            .SingleOrDefaultAsync(cancel);
        if (profile is null) return TypedResults.NotFound();

        var providers = await db.Set<AuthAccount>().Where(row => row.UserId == caller)
            .Select(row => row.ProviderId).Distinct().OrderBy(id => id).ToListAsync(cancel);
        var signInMethods = providers.Select(provider => provider switch
        {
            "credential" => "Email and password",
            "github" => "GitHub",
            "google" => "Google",
            _ => provider
        }).ToArray();

        var memberships = await (
            from membership in db.TeamMembers
            join team in db.Teams on membership.TeamId equals team.Id
            where membership.UserId == caller
            orderby membership.JoinedAt, membership.TeamId
            select new
            {
                membership.TeamId,
                TeamName = team.Name,
                Role = team.OwnerUserId == caller ? "owner" : membership.Role,
                membership.JoinedAt,
                membership.IsFavorite,
                membership.IsExpanded
            }).ToListAsync(cancel);

        var saved = await db.UserPreferences.AsNoTracking().SingleOrDefaultAsync(row => row.UserId == caller, cancel);
        var commentEmails = await db.NotificationSettings.Where(row => row.UserId == caller)
            .Select(row => (bool?)row.CommentEmails).SingleOrDefaultAsync(cancel);
        var preferences = new
        {
            TimeZone = saved?.TimeZone ?? PreferenceEndpoints.DefaultTimeZone,
            StartPage = saved?.StartPage ?? "dashboard",
            StartTeamId = saved?.StartTeamId,
            ShowArchivedRequirements = saved?.ShowArchivedRequirements ?? false,
            Theme = saved?.Theme ?? "light",
            ReduceMotion = saved?.ReduceMotion ?? "system",
            TextSize = saved?.TextSize ?? "default",
            UnderlineLinks = saved?.UnderlineLinks ?? false,
            UpdatedAt = saved?.UpdatedAt,
            CommentEmails = commentEmails ?? true
        };
        var comments = await db.RequirementComments.Where(row => row.AuthorId == caller)
            .OrderBy(row => row.CreatedAt).ThenBy(row => row.Id)
            .Select(row => new { row.Id, row.RequirementId, row.Body, row.CreatedAt, row.EditedAt, row.DeletedAt })
            .ToListAsync(cancel);
        var decisions = await db.RequirementReviews.Where(row => row.DecidedBy == caller)
            .OrderBy(row => row.DecidedAt).ThenBy(row => row.Id)
            .Select(row => new { row.Id, row.RequirementId, row.Decision, row.Note, row.RequirementVersion, row.CriteriaVersion, row.DecidedAt })
            .ToListAsync(cancel);

        return TypedResults.Ok(new { profile, signInMethods, memberships, preferences, comments, decisions });
    }
}
