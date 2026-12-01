using System.Globalization;
using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.IdentityModel.JsonWebTokens;

namespace SpecThread.Api.RateLimiting;

// Per-user limits on writes (ADR-097), so one member, or a script holding a member's session, can't
// flood the API or, through comments, everyone's inbox (ADR-059). Reads are not limited. Each signed-in
// user may make RateLimits:WritesPerMinute writes a minute (60 when unset) and, within those,
// RateLimits:CommentsPerMinute new comments and replies (10 when unset), each of which is emailed. Past a limit the API answers
// 429 with a Retry-After header. Deliveries from GitHub (ADR-086) and anonymous requests are not
// limited here: deliveries are signed, and anonymous writes are refused with 401 anyway.
internal static class RateLimitSetup
{
    public const string Comments = "comments";
    private const int DefaultWritesPerMinute = 60;
    private const int DefaultCommentsPerMinute = 10;

    public static void AddSpecThreadRateLimits(this WebApplicationBuilder builder)
    {
        var writes = Limit(builder.Configuration, "RateLimits:WritesPerMinute", DefaultWritesPerMinute);
        var comments = Limit(builder.Configuration, "RateLimits:CommentsPerMinute", DefaultCommentsPerMinute);
        builder.Services.AddRateLimiter(options =>
        {
            options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(context =>
                IsWrite(context.Request.Method) && UserOf(context) is { } user
                    ? RateLimitPartition.GetFixedWindowLimiter($"writes:{user}", _ => PerMinute(writes))
                    : RateLimitPartition.GetNoLimiter("unlimited"));
            options.AddPolicy(Comments, context => UserOf(context) is { } user
                ? RateLimitPartition.GetFixedWindowLimiter($"comments:{user}", _ => PerMinute(comments))
                : RateLimitPartition.GetNoLimiter("unlimited"));
            options.OnRejected = async (context, cancel) =>
            {
                var response = context.HttpContext.Response;
                response.StatusCode = StatusCodes.Status429TooManyRequests;
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                {
                    response.Headers.RetryAfter = ((int)Math.Ceiling(retryAfter.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
                }
                await TypedResults.Problem("You're making changes too quickly. Wait a minute and try again.",
                    statusCode: StatusCodes.Status429TooManyRequests).ExecuteAsync(context.HttpContext);
            };
        });
    }

    private static bool IsWrite(string method) => !(HttpMethods.IsGet(method) || HttpMethods.IsHead(method) || HttpMethods.IsOptions(method));

    // The signed-in user's ID, from the validated JWT; null when the request isn't signed in.
    private static string? UserOf(HttpContext context) =>
        context.User.Identity?.IsAuthenticated == true ? context.User.FindFirstValue(JwtRegisteredClaimNames.Sub) : null;

    private static FixedWindowRateLimiterOptions PerMinute(int permits) => new()
    {
        PermitLimit = permits,
        Window = TimeSpan.FromMinutes(1),
        QueueLimit = 0,
        AutoReplenishment = true,
    };

    // A positive whole number, or the default; anything else is a configuration mistake worth stopping for.
    private static int Limit(IConfiguration configuration, string key, int fallback)
    {
        var value = configuration[key];
        if (string.IsNullOrWhiteSpace(value)) return fallback;
        return int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out var parsed) && parsed > 0
            ? parsed
            : throw new InvalidOperationException($"{key} must be a positive whole number.");
    }
}
