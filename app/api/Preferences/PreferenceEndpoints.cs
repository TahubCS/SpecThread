using System.Security.Claims;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using SpecThread.Api.Data;
using SpecThread.Api.Projects;
using SpecThread.Api.Teams;

namespace SpecThread.Api.Preferences;

// A user's own settings (US-37, ADR-075). Only the caller reads or writes their own; there is no
// way to address someone else's. Until the first save, reads answer the defaults.
internal static partial class PreferenceEndpoints
{
    public const string DefaultTimeZone = "UTC";
    public const int MaxTimeZoneLength = 64;
    private static readonly string[] StartPages = ["dashboard", "projects", "team"];

    public static void MapPreferenceEndpoints(this IEndpointRouteBuilder app)
    {
        var preferences = app.MapGroup("/me/preferences").WithTags("Preferences").WithMetadata(ProjectEndpoints.Unauthorized);
        preferences.MapGet("/", Get).WithName("GetPreferences");
        preferences.MapPut("/", Save).WithName("SavePreferences").ProducesProblem(StatusCodes.Status403Forbidden);
        preferences.MapPut("/accessibility", SaveAccessibility).WithName("SaveAccessibility").ProducesProblem(StatusCodes.Status403Forbidden);
        app.MapGet("/time-zones", TimeZones).WithTags("Preferences").WithName("ListTimeZones").WithMetadata(ProjectEndpoints.Unauthorized);
    }

    // IANA names only, such as "UTC" or "America/New_York", and only those this server knows.
    [GeneratedRegex(@"^[A-Za-z][A-Za-z0-9_+\-]*(/[A-Za-z0-9_+\-]+){0,2}$")]
    private static partial Regex TimeZoneName();

    internal static bool IsKnownTimeZone(string value) =>
        value.Length <= MaxTimeZoneLength && TimeZoneName().IsMatch(value) &&
        TimeZoneInfo.TryFindSystemTimeZoneById(value, out var zone) && zone.HasIanaId;

    // The zones this server accepts, so the form never offers one it would refuse. UTC first.
    private static Ok<List<string>> TimeZones() =>
        TypedResults.Ok(TimeZoneInfo.GetSystemTimeZones().Select(zone => zone.Id).Append(DefaultTimeZone)
            .Where(IsKnownTimeZone).Distinct().OrderBy(id => id == DefaultTimeZone ? 0 : 1).ThenBy(id => id, StringComparer.Ordinal).ToList());

    private static async Task<Ok<PreferencesResponse>> Get(ClaimsPrincipal user, SpecThreadDbContext db, CancellationToken cancel)
    {
        var userId = user.CallerId();
        var saved = await db.UserPreferences.AsNoTracking().SingleOrDefaultAsync(p => p.UserId == userId, cancel);
        if (saved is null) return TypedResults.Ok(new PreferencesResponse(DefaultTimeZone, "dashboard", null, false, null, "light", "system", "default", false));
        // A team the caller has left no longer opens: the start page falls back to the dashboard.
        var team = saved.StartTeamId is { } teamId && await TeamEndpoints.ForCaller(db, userId).AnyAsync(t => t.Id == teamId, cancel);
        return TypedResults.Ok(new PreferencesResponse(saved.TimeZone, team || saved.StartPage != "team" ? saved.StartPage : "dashboard",
            team ? saved.StartTeamId : null, saved.ShowArchivedRequirements, saved.UpdatedAt, saved.Theme,
            saved.ReduceMotion, saved.TextSize, saved.UnderlineLinks));
    }

    private static async Task<Results<Ok<PreferencesResponse>, ValidationProblem, ProblemHttpResult>> Save(
        SavePreferencesRequest request, ClaimsPrincipal user, SpecThreadDbContext db, CancellationToken cancel)
    {
        var userId = user.CallerId();
        var errors = new Dictionary<string, string[]>();
        var timeZone = request.TimeZone?.Trim() ?? "";
        if (!IsKnownTimeZone(timeZone)) errors["timeZone"] = ["Choose a time zone from the list."];
        var startPage = request.StartPage ?? "";
        if (!StartPages.Contains(startPage)) errors["startPage"] = ["Choose Dashboard, Projects, or one of your teams."];
        else if (startPage == "team")
        {
            if (request.StartTeamId is not { } teamId || !await TeamEndpoints.ForCaller(db, userId).AnyAsync(t => t.Id == teamId, cancel))
                errors["startTeamId"] = ["Choose one of your teams."];
        }
        else if (request.StartTeamId is not null) errors["startTeamId"] = ["A team is chosen only for a team's projects."];
        if (request.ShowArchivedRequirements is null) errors["showArchivedRequirements"] = ["Choose whether to show archived requirements."];
        if (request.Theme is not null and not ("light" or "dark" or "system"))
            errors["theme"] = ["Choose Light, Dark, or System."];
        if (errors.Count > 0) return TypedResults.ValidationProblem(errors);
        if (!await db.Set<AuthUser>().AnyAsync(u => u.Id == userId, cancel))
            return TypedResults.Problem("The signed-in user has no account record.", statusCode: StatusCodes.Status403Forbidden);

        var startTeamId = startPage == "team" ? request.StartTeamId : null;
        var showArchived = request.ShowArchivedRequirements!.Value;
        // One statement, so two first saves at once can't both insert.
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO public.user_preferences (user_id, time_zone, start_page, start_team_id, show_archived_requirements, updated_at, theme)
            VALUES ({userId}, {timeZone}, {startPage}, {startTeamId}, {showArchived}, now(), {request.Theme ?? "light"})
            ON CONFLICT (user_id) DO UPDATE SET time_zone = EXCLUDED.time_zone, start_page = EXCLUDED.start_page,
                start_team_id = EXCLUDED.start_team_id, show_archived_requirements = EXCLUDED.show_archived_requirements,
                updated_at = EXCLUDED.updated_at,
                theme = CASE WHEN {request.Theme is not null} THEN EXCLUDED.theme ELSE user_preferences.theme END
            """, cancel);
        var saved = await db.UserPreferences.AsNoTracking().SingleAsync(p => p.UserId == userId, cancel);
        return TypedResults.Ok(new PreferencesResponse(saved.TimeZone, saved.StartPage, saved.StartTeamId, saved.ShowArchivedRequirements, saved.UpdatedAt, saved.Theme,
            saved.ReduceMotion, saved.TextSize, saved.UnderlineLinks));
    }
    private static async Task<Results<NoContent, ValidationProblem, ProblemHttpResult>> SaveAccessibility(
        SaveAccessibilityRequest request, ClaimsPrincipal user, SpecThreadDbContext db, CancellationToken cancel)
    {
        var errors = new Dictionary<string, string[]>();
        if (request.ReduceMotion is not ("system" or "always" or "never"))
            errors["reduceMotion"] = ["Choose how to reduce motion."];
        if (request.TextSize is not ("default" or "large" or "larger"))
            errors["textSize"] = ["Choose a text size."];
        if (request.UnderlineLinks is null)
            errors["underlineLinks"] = ["Choose whether to underline links."];
        if (errors.Count > 0) return TypedResults.ValidationProblem(errors);

        var userId = user.CallerId();
        if (!await db.Set<AuthUser>().AnyAsync(u => u.Id == userId, cancel))
            return TypedResults.Problem("The signed-in user has no account record.", statusCode: StatusCodes.Status403Forbidden);

        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO public.user_preferences (user_id, reduce_motion, text_size, underline_links, updated_at)
            VALUES ({userId}, {request.ReduceMotion}, {request.TextSize}, {request.UnderlineLinks}, now())
            ON CONFLICT (user_id) DO UPDATE SET reduce_motion = EXCLUDED.reduce_motion,
                text_size = EXCLUDED.text_size, underline_links = EXCLUDED.underline_links, updated_at = EXCLUDED.updated_at
            """, cancel);
        return TypedResults.NoContent();
    }

}

internal sealed record PreferencesResponse(string TimeZone, string StartPage, Guid? StartTeamId, bool ShowArchivedRequirements, DateTime? UpdatedAt, string Theme,
    string ReduceMotion, string TextSize, bool UnderlineLinks);

internal sealed record SavePreferencesRequest(string? TimeZone, string? StartPage, Guid? StartTeamId, bool? ShowArchivedRequirements, string? Theme);

internal sealed record SaveAccessibilityRequest(string? ReduceMotion, string? TextSize, bool? UnderlineLinks);
