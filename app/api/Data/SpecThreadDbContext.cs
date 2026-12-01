using Microsoft.EntityFrameworkCore;

namespace SpecThread.Api.Data;

public sealed class SpecThreadDbContext(DbContextOptions<SpecThreadDbContext> options)
    : DbContext(options)
{
    public DbSet<Project> Projects => Set<Project>();
    public DbSet<ProjectEvent> ProjectEvents => Set<ProjectEvent>();
    public DbSet<RepositorySyncEvent> RepositorySyncEvents => Set<RepositorySyncEvent>();
    public DbSet<ProjectMember> ProjectMembers => Set<ProjectMember>();
    public DbSet<Requirement> Requirements => Set<Requirement>();
    public DbSet<AcceptanceCriterion> AcceptanceCriteria => Set<AcceptanceCriterion>();
    public DbSet<RequirementCriteriaVersion> RequirementCriteriaVersions => Set<RequirementCriteriaVersion>();
    public DbSet<ProjectRepository> ProjectRepositories => Set<ProjectRepository>();
    public DbSet<RequirementEvidence> RequirementEvidence => Set<RequirementEvidence>();
    public DbSet<RequirementReview> RequirementReviews => Set<RequirementReview>();
    public DbSet<RequirementEvidenceEvent> RequirementEvidenceEvents => Set<RequirementEvidenceEvent>();
    public DbSet<RequirementEvidenceSuggestion> RequirementEvidenceSuggestions => Set<RequirementEvidenceSuggestion>();
    public DbSet<Team> Teams => Set<Team>();
    public DbSet<TeamMember> TeamMembers => Set<TeamMember>();
    public DbSet<UserOnboarding> UserOnboardings => Set<UserOnboarding>();
    public DbSet<UserPreferences> UserPreferences => Set<UserPreferences>();
    public DbSet<NotificationSettings> NotificationSettings => Set<NotificationSettings>();
    public DbSet<TeamInvitation> TeamInvitations => Set<TeamInvitation>();
    public DbSet<Document> Documents => Set<Document>();
    public DbSet<DocumentContent> DocumentContents => Set<DocumentContent>();
    public DbSet<RequirementDocument> RequirementDocuments => Set<RequirementDocument>();
    public DbSet<RequirementFollowUp> RequirementFollowUps => Set<RequirementFollowUp>();
    public DbSet<RequirementFollowUpEvent> RequirementFollowUpEvents => Set<RequirementFollowUpEvent>();
    public DbSet<RequirementComment> RequirementComments => Set<RequirementComment>();
    public DbSet<RequirementCommentEvent> RequirementCommentEvents => Set<RequirementCommentEvent>();
    public DbSet<RequirementEvent> RequirementEvents => Set<RequirementEvent>();
    public DbSet<ProjectRelease> ProjectReleases => Set<ProjectRelease>();
    public DbSet<ProjectVerification> ProjectVerifications => Set<ProjectVerification>();
    public DbSet<VerificationRun> VerificationRuns => Set<VerificationRun>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.HasDefaultSchema("public");

        model.Entity<AuthUser>().ToTable("user");
        model.Entity<AuthSession>().ToTable("session");
        model.Entity<AuthAccount>().ToTable("account");
        model.Entity<AuthVerification>().ToTable("verification");
        model.Entity<AuthSigningKey>().ToTable("jwks");
        model.Entity<AuthRateLimit>().ToTable("rateLimit");

        // Preserve Better Auth's default text IDs and case-sensitive field names.
        foreach (var type in new[] { typeof(AuthUser), typeof(AuthSession), typeof(AuthAccount), typeof(AuthVerification), typeof(AuthSigningKey), typeof(AuthRateLimit) })
        {
            var entity = model.Entity(type);
            entity.HasKey("Id");
            entity.Property<string>("Id").ValueGeneratedNever();
            foreach (var property in entity.Metadata.GetProperties())
            {
                property.SetColumnName(char.ToLowerInvariant(property.Name[0]) + property.Name[1..]);
            }
        }

        model.Entity<AuthUser>().HasIndex(x => x.Email).IsUnique();
        model.Entity<AuthUser>().Property(x => x.EmailVerified).HasDefaultValue(false);
        model.Entity<AuthSession>().HasIndex(x => x.Token).IsUnique();
        model.Entity<AuthSession>().HasOne<AuthUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        model.Entity<AuthAccount>().HasOne<AuthUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        model.Entity<AuthAccount>().HasIndex(x => new { x.ProviderId, x.AccountId }).IsUnique();
        model.Entity<AuthVerification>().HasIndex(x => x.Identifier);
        model.Entity<AuthRateLimit>().HasIndex(x => x.Key).IsUnique();
        model.Entity<AuthRateLimit>().HasIndex(x => x.LastRequest);

        var team = model.Entity<Team>();
        team.ToTable("teams", table => table.HasCheckConstraint("ck_teams_name", "length(btrim(name)) > 0"));
        team.HasKey(x => x.Id);
        team.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        team.Property(x => x.Name).HasColumnName("name").HasMaxLength(200);
        team.Property(x => x.Description).HasColumnName("description").HasMaxLength(10_000);
        team.Property(x => x.OwnerUserId).HasColumnName("owner_user_id");
        team.Property(x => x.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("now()");
        team.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.OwnerUserId).OnDelete(DeleteBehavior.Restrict);

        var teamMember = model.Entity<TeamMember>();
        teamMember.ToTable("team_members", table => table.HasCheckConstraint("ck_team_members_role", "role IN ('admin', 'member', 'reviewer', 'observer')"));
        teamMember.HasKey(x => new { x.TeamId, x.UserId });
        teamMember.Property(x => x.TeamId).HasColumnName("team_id");
        teamMember.Property(x => x.UserId).HasColumnName("user_id");
        teamMember.Property(x => x.Role).HasColumnName("role").HasDefaultValue("member");
        teamMember.Property(x => x.JoinedAt).HasColumnName("joined_at").HasDefaultValueSql("now()");
        teamMember.Property(x => x.IsFavorite).HasColumnName("is_favorite").HasDefaultValue(false);
        teamMember.Property(x => x.IsExpanded).HasColumnName("is_expanded").HasDefaultValue(true);
        teamMember.HasIndex(x => x.UserId);
        teamMember.HasOne<Team>().WithMany().HasForeignKey(x => x.TeamId).OnDelete(DeleteBehavior.Restrict);
        teamMember.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);

        var onboarding = model.Entity<UserOnboarding>();
        onboarding.ToTable("user_onboarding");
        onboarding.HasKey(x => x.UserId);
        onboarding.Property(x => x.UserId).HasColumnName("user_id");
        onboarding.Property(x => x.CompletedAt).HasColumnName("completed_at");
        onboarding.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);

        var preferences = model.Entity<UserPreferences>();
        preferences.ToTable("user_preferences", table =>
        {
            table.HasCheckConstraint("ck_user_preferences_reduce_motion", "reduce_motion IN ('system', 'always', 'never')");
            table.HasCheckConstraint("ck_user_preferences_text_size", "text_size IN ('default', 'large', 'larger')");
            table.HasCheckConstraint("ck_user_preferences_theme", "theme IN ('light', 'dark', 'system')");
            table.HasCheckConstraint("ck_user_preferences_time_zone", "length(time_zone) BETWEEN 1 AND 64");
            table.HasCheckConstraint("ck_user_preferences_start_page",
                "start_page IN ('dashboard', 'projects', 'team') AND (start_page = 'team') = (start_team_id IS NOT NULL)");
        });
        preferences.HasKey(x => x.UserId);
        preferences.Property(x => x.UserId).HasColumnName("user_id");
        preferences.Property(x => x.ReduceMotion).HasColumnName("reduce_motion").HasDefaultValue("system");
        preferences.Property(x => x.TextSize).HasColumnName("text_size").HasDefaultValue("default");
        preferences.Property(x => x.UnderlineLinks).HasColumnName("underline_links").HasDefaultValue(false);
        preferences.Property(x => x.Theme).HasColumnName("theme").HasDefaultValue("light");
        preferences.Property(x => x.TimeZone).HasColumnName("time_zone").HasDefaultValue("UTC");
        preferences.Property(x => x.StartPage).HasColumnName("start_page").HasDefaultValue("dashboard");
        preferences.Property(x => x.StartTeamId).HasColumnName("start_team_id");
        preferences.Property(x => x.ShowArchivedRequirements).HasColumnName("show_archived_requirements").HasDefaultValue(false);
        preferences.Property(x => x.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("now()");
        preferences.HasIndex(x => x.StartTeamId);
        preferences.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        preferences.HasOne<Team>().WithMany().HasForeignKey(x => x.StartTeamId).OnDelete(DeleteBehavior.Restrict);

        var notifications = model.Entity<NotificationSettings>();
        notifications.ToTable("notification_settings");
        notifications.HasKey(x => x.UserId);
        notifications.Property(x => x.UserId).HasColumnName("user_id");
        notifications.Property(x => x.CommentEmails).HasColumnName("comment_emails");
        notifications.Property(x => x.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("now()");
        notifications.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);

        var invitation = model.Entity<TeamInvitation>();
        invitation.ToTable("team_invitations", table =>
        {
            table.HasCheckConstraint("ck_team_invitations_role", "role IN ('admin', 'member', 'reviewer', 'observer')");
            table.HasCheckConstraint("ck_team_invitations_expiry", "expires_at > issued_at");
            table.HasCheckConstraint("ck_team_invitations_resolution", "accepted_at IS NULL OR revoked_at IS NULL");
        });
        invitation.HasKey(x => x.Id);
        invitation.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        invitation.Property(x => x.TeamId).HasColumnName("team_id");
        invitation.Property(x => x.Email).HasColumnName("email").HasMaxLength(254);
        invitation.Property(x => x.Role).HasColumnName("role");
        invitation.Property(x => x.InvitedBy).HasColumnName("invited_by");
        invitation.Property(x => x.TokenHash).HasColumnName("token_hash").HasMaxLength(64);
        invitation.Property(x => x.CreatedAt).HasColumnName("created_at");
        invitation.Property(x => x.IssuedAt).HasColumnName("issued_at");
        invitation.Property(x => x.ExpiresAt).HasColumnName("expires_at");
        invitation.Property(x => x.AcceptedAt).HasColumnName("accepted_at");
        invitation.Property(x => x.AcceptedBy).HasColumnName("accepted_by");
        invitation.Property(x => x.RevokedAt).HasColumnName("revoked_at");
        invitation.HasIndex(x => x.TokenHash).IsUnique();
        invitation.HasIndex(x => new { x.TeamId, x.Email }).IsUnique().HasFilter("accepted_at IS NULL AND revoked_at IS NULL");
        invitation.HasOne<Team>().WithMany().HasForeignKey(x => x.TeamId).OnDelete(DeleteBehavior.Restrict);
        invitation.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.InvitedBy).OnDelete(DeleteBehavior.Restrict);
        invitation.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.AcceptedBy).OnDelete(DeleteBehavior.Restrict);

        var project = model.Entity<Project>();
        project.ToTable("projects", table => table.HasCheckConstraint("ck_projects_name", "length(btrim(name)) > 0"));
        project.HasKey(x => x.Id);
        project.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        project.Property(x => x.Name).HasColumnName("name");
        project.Property(x => x.TeamId).HasColumnName("team_id");
        project.Property(x => x.OwnerUserId).HasColumnName("owner_user_id");
        project.Property(x => x.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("now()");
        project.Property(x => x.ArchivedAt).HasColumnName("archived_at");
        project.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.OwnerUserId).OnDelete(DeleteBehavior.Restrict);
        project.HasOne<Team>().WithMany().HasForeignKey(x => x.TeamId).OnDelete(DeleteBehavior.Restrict);

        var member = model.Entity<ProjectMember>();
        member.ToTable("project_members");
        member.HasKey(x => new { x.ProjectId, x.UserId });
        member.Property(x => x.ProjectId).HasColumnName("project_id");
        member.Property(x => x.UserId).HasColumnName("user_id");
        member.Property(x => x.JoinedAt).HasColumnName("joined_at").HasDefaultValueSql("now()");
        member.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Restrict);
        member.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);

        var requirement = model.Entity<Requirement>();
        requirement.ToTable("requirements", table =>
        {
            table.HasCheckConstraint("ck_requirements_title", "length(btrim(title)) > 0");
            table.HasCheckConstraint("ck_requirements_version", "version > 0");
            table.HasCheckConstraint("ck_requirements_milestone", "milestone IS NULL OR (btrim(milestone) = milestone AND length(milestone) BETWEEN 1 AND 100)");
        });
        requirement.HasKey(x => x.Id);
        requirement.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        requirement.Property(x => x.ProjectId).HasColumnName("project_id");
        requirement.Property(x => x.Title).HasColumnName("title");
        requirement.Property(x => x.Description).HasColumnName("description");
        requirement.Property(x => x.CreatedBy).HasColumnName("created_by");
        requirement.Property(x => x.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("now()");
        requirement.Property(x => x.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("now()");
        requirement.Property(x => x.UpdatedBy).HasColumnName("updated_by");
        requirement.Property(x => x.ArchivedAt).HasColumnName("archived_at");
        requirement.Property(x => x.Milestone).HasColumnName("milestone").HasMaxLength(100);
        requirement.Property(x => x.Version).HasColumnName("version").HasDefaultValue(1).IsConcurrencyToken();
        requirement.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Restrict);
        requirement.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.Restrict);
        requirement.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.UpdatedBy).OnDelete(DeleteBehavior.Restrict);

        var criterion = model.Entity<AcceptanceCriterion>();
        criterion.ToTable("acceptance_criteria", table =>
        {
            table.HasCheckConstraint("ck_criteria_text", "length(btrim(text)) > 0");
            table.HasCheckConstraint("ck_criteria_position", "position >= 0");
        });
        criterion.HasKey(x => x.Id);
        criterion.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        criterion.Property(x => x.RequirementId).HasColumnName("requirement_id");
        criterion.Property(x => x.Text).HasColumnName("text");
        criterion.Property(x => x.Position).HasColumnName("position");
        criterion.HasIndex(x => new { x.RequirementId, x.Position }).IsUnique();
        criterion.HasOne<Requirement>().WithMany().HasForeignKey(x => x.RequirementId).OnDelete(DeleteBehavior.Restrict);

        var criteriaVersion = model.Entity<RequirementCriteriaVersion>();
        criteriaVersion.ToTable("requirement_criteria_versions", table =>
        {
            table.HasCheckConstraint("ck_requirement_criteria_versions_number", "number > 0");
            // An array of criterion texts, possibly empty; nothing else is ever read back (ADR-051).
            table.HasCheckConstraint("ck_requirement_criteria_versions_criteria",
                "jsonb_typeof(criteria) = 'array' AND NOT jsonb_path_exists(criteria, 'strict $[*] ? (@.type() != \"string\")')");
        });
        criteriaVersion.HasKey(x => x.Id);
        criteriaVersion.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        criteriaVersion.Property(x => x.RequirementId).HasColumnName("requirement_id");
        criteriaVersion.Property(x => x.Number).HasColumnName("number");
        criteriaVersion.Property(x => x.Criteria).HasColumnName("criteria").HasColumnType("jsonb");
        criteriaVersion.Property(x => x.CreatedBy).HasColumnName("created_by");
        criteriaVersion.Property(x => x.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("now()");
        criteriaVersion.HasIndex(x => new { x.RequirementId, x.Number }).IsUnique();
        criteriaVersion.HasOne<Requirement>().WithMany().HasForeignKey(x => x.RequirementId).OnDelete(DeleteBehavior.Restrict);
        criteriaVersion.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.Restrict);

        var projectEvent = model.Entity<ProjectEvent>();
        projectEvent.ToTable("project_events", table =>
        {
            table.HasCheckConstraint("ck_project_events_action",
                "action IN ('created', 'renamed', 'archived', 'restored', 'connected', 'disconnected')");
            table.HasCheckConstraint("ck_project_events_names",
                "(old_name IS NOT NULL) = (action = 'renamed') AND (new_name IS NOT NULL) = (action = 'renamed') " +
                "AND (old_name IS NULL OR (length(btrim(old_name)) > 0 AND length(btrim(new_name)) > 0 AND old_name <> new_name))");
            table.HasCheckConstraint("ck_project_events_repository",
                "(repository IS NOT NULL) = (action IN ('connected', 'disconnected')) AND (repository IS NULL OR length(btrim(repository)) > 0)");
        });
        projectEvent.HasKey(x => x.Id);
        projectEvent.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        projectEvent.Property(x => x.ProjectId).HasColumnName("project_id");
        projectEvent.Property(x => x.Action).HasColumnName("action");
        projectEvent.Property(x => x.Actor).HasColumnName("actor");
        projectEvent.Property(x => x.OccurredAt).HasColumnName("occurred_at");
        projectEvent.Property(x => x.OldName).HasColumnName("old_name").HasMaxLength(200);
        projectEvent.Property(x => x.NewName).HasColumnName("new_name").HasMaxLength(200);
        projectEvent.Property(x => x.Repository).HasColumnName("repository");
        projectEvent.HasIndex(x => new { x.ProjectId, x.OccurredAt, x.Id });
        projectEvent.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Restrict);
        projectEvent.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.Actor).OnDelete(DeleteBehavior.Restrict);

        var syncEvent = model.Entity<RepositorySyncEvent>();
        syncEvent.ToTable("repository_sync_events", table =>
        {
            table.HasCheckConstraint("ck_repository_sync_events_kind", "kind IN ('delivery', 'refresh', 'verification_refresh')");
            table.HasCheckConstraint("ck_repository_sync_events_result",
                "(kind = 'delivery' AND result IN ('received', 'queued', 'dropped')) OR (kind <> 'delivery' AND result IN ('saved', 'failed'))");
            table.HasCheckConstraint("ck_repository_sync_events_shape",
                "(kind = 'delivery') = (github_event IS NOT NULL AND refreshes IS NOT NULL AND requirement_id IS NULL) " +
                "AND (refreshes IS NULL OR refreshes >= 0) AND ((failure IS NOT NULL) = (result = 'failed'))");
        });
        syncEvent.HasKey(x => x.Id);
        syncEvent.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        syncEvent.Property(x => x.ProjectId).HasColumnName("project_id");
        syncEvent.Property(x => x.OccurredAt).HasColumnName("occurred_at");
        syncEvent.Property(x => x.Kind).HasColumnName("kind").HasMaxLength(30);
        syncEvent.Property(x => x.GitHubEvent).HasColumnName("github_event").HasMaxLength(30);
        syncEvent.Property(x => x.RequirementId).HasColumnName("requirement_id");
        syncEvent.Property(x => x.Result).HasColumnName("result").HasMaxLength(20);
        syncEvent.Property(x => x.Refreshes).HasColumnName("refreshes");
        syncEvent.Property(x => x.Failure).HasColumnName("failure").HasMaxLength(30);
        syncEvent.HasIndex(x => new { x.ProjectId, x.OccurredAt, x.Id });
        syncEvent.HasIndex(x => x.RequirementId);
        syncEvent.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Restrict);
        syncEvent.HasOne<Requirement>().WithMany().HasForeignKey(x => x.RequirementId).OnDelete(DeleteBehavior.Restrict);

        var repository = model.Entity<ProjectRepository>();
        repository.ToTable("project_repositories", table =>
        {
            table.HasCheckConstraint("ck_project_repositories_ids", "installation_id > 0 AND repository_id > 0");
            table.HasCheckConstraint("ck_project_repositories_name", "length(btrim(owner)) > 0 AND length(btrim(name)) > 0");
        });
        repository.HasKey(x => x.ProjectId);
        repository.Property(x => x.ProjectId).HasColumnName("project_id").ValueGeneratedNever();
        repository.Property(x => x.InstallationId).HasColumnName("installation_id");
        repository.Property(x => x.RepositoryId).HasColumnName("repository_id");
        repository.Property(x => x.Owner).HasColumnName("owner");
        repository.Property(x => x.Name).HasColumnName("name");
        repository.Property(x => x.IsPrivate).HasColumnName("is_private");
        repository.Property(x => x.ConnectedBy).HasColumnName("connected_by");
        repository.Property(x => x.ConnectedAt).HasColumnName("connected_at").HasDefaultValueSql("now()");
        repository.HasOne<Project>().WithOne().HasForeignKey<ProjectRepository>(x => x.ProjectId).OnDelete(DeleteBehavior.Restrict);
        // A webhook delivery finds the projects connected to its repository (ADR-093).
        repository.HasIndex(x => x.RepositoryId);
        repository.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.ConnectedBy).OnDelete(DeleteBehavior.Restrict);

        var evidence = model.Entity<RequirementEvidence>();
        evidence.ToTable("requirement_evidence", table =>
        {
            table.HasCheckConstraint("ck_requirement_evidence_kind", "kind IN ('issue', 'pull_request', 'commit', 'release')");
            table.HasCheckConstraint("ck_requirement_evidence_state", "state IS NULL OR state IN ('open', 'closed', 'merged')");
            table.HasCheckConstraint("ck_requirement_evidence_repository", "repository_id > 0");
            // A commit is identified by its SHA; an issue or pull request by its number, and it has a
            // state; a release by its tag.
            table.HasCheckConstraint("ck_requirement_evidence_identity",
                "(kind = 'commit' AND sha IS NOT NULL AND sha ~ '^[0-9a-f]{40}$' AND number IS NULL AND state IS NULL AND tag IS NULL) OR " +
                "(kind IN ('issue', 'pull_request') AND number IS NOT NULL AND number > 0 AND state IS NOT NULL AND tag IS NULL) OR " +
                "(kind = 'release' AND tag IS NOT NULL AND length(btrim(tag)) > 0 AND number IS NULL AND state IS NULL)");
            table.HasCheckConstraint("ck_requirement_evidence_source", "source IN ('manual', 'suggested')");
            table.HasCheckConstraint("ck_requirement_evidence_checks", "COALESCE(check_count, 0) >= 0");
            table.HasCheckConstraint("ck_requirement_evidence_changes",
                "COALESCE(additions, 0) >= 0 AND COALESCE(deletions, 0) >= 0 AND COALESCE(changed_files, 0) >= 0 AND COALESCE(commit_count, 0) >= 0");
        });
        evidence.HasKey(x => x.Id);
        evidence.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        evidence.Property(x => x.RequirementId).HasColumnName("requirement_id");
        evidence.Property(x => x.Kind).HasColumnName("kind");
        evidence.Property(x => x.RepositoryId).HasColumnName("repository_id");
        evidence.Property(x => x.RepositoryOwner).HasColumnName("repository_owner");
        evidence.Property(x => x.RepositoryName).HasColumnName("repository_name");
        evidence.Property(x => x.Number).HasColumnName("number");
        evidence.Property(x => x.Sha).HasColumnName("sha");
        evidence.Property(x => x.MergeSha).HasColumnName("merge_sha");
        evidence.Property(x => x.Tag).HasColumnName("tag");
        evidence.Property(x => x.Prerelease).HasColumnName("prerelease");
        evidence.Property(x => x.Contains).HasColumnName("contains").HasColumnType("jsonb");
        evidence.Property(x => x.Additions).HasColumnName("additions");
        evidence.Property(x => x.Deletions).HasColumnName("deletions");
        evidence.Property(x => x.ChangedFiles).HasColumnName("changed_files");
        evidence.Property(x => x.CommitCount).HasColumnName("commit_count");
        evidence.Property(x => x.Commits).HasColumnName("commits").HasColumnType("jsonb");
        evidence.Property(x => x.Checks).HasColumnName("checks").HasColumnType("jsonb");
        evidence.Property(x => x.CheckCount).HasColumnName("check_count");
        evidence.Property(x => x.ChecksReadAt).HasColumnName("checks_read_at");
        evidence.Property(x => x.Source).HasColumnName("source").HasDefaultValue("manual");
        evidence.Property(x => x.Title).HasColumnName("title");
        evidence.Property(x => x.State).HasColumnName("state");
        evidence.Property(x => x.Author).HasColumnName("author");
        evidence.Property(x => x.Url).HasColumnName("url");
        evidence.Property(x => x.GitHubCreatedAt).HasColumnName("github_created_at");
        evidence.Property(x => x.GitHubUpdatedAt).HasColumnName("github_updated_at");
        evidence.Property(x => x.GitHubClosedAt).HasColumnName("github_closed_at");
        evidence.Property(x => x.LinkedBy).HasColumnName("linked_by");
        evidence.Property(x => x.LinkedAt).HasColumnName("linked_at").HasDefaultValueSql("now()");
        evidence.Property(x => x.RefreshedAt).HasColumnName("refreshed_at").HasDefaultValueSql("now()");
        evidence.HasIndex(x => new { x.RequirementId, x.RepositoryId, x.Number }).IsUnique();
        evidence.HasIndex(x => new { x.RequirementId, x.RepositoryId, x.Sha }).IsUnique().HasFilter("kind = 'commit'");
        evidence.HasIndex(x => new { x.RequirementId, x.RepositoryId, x.Tag }).IsUnique().HasFilter("kind = 'release'");
        // Webhook deliveries name a repository and an item, commit, or tag, not a requirement (ADR-093).
        evidence.HasIndex(x => new { x.RepositoryId, x.Number });
        evidence.HasIndex(x => new { x.RepositoryId, x.Sha });
        evidence.HasIndex(x => new { x.RepositoryId, x.MergeSha });
        evidence.HasIndex(x => new { x.RepositoryId, x.Tag });
        evidence.HasOne<Requirement>().WithMany().HasForeignKey(x => x.RequirementId).OnDelete(DeleteBehavior.Restrict);
        evidence.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.LinkedBy).OnDelete(DeleteBehavior.Restrict);

        var evidenceEvent = model.Entity<RequirementEvidenceEvent>();
        evidenceEvent.ToTable("requirement_evidence_events", table =>
        {
            table.HasCheckConstraint("ck_requirement_evidence_events_action",
                "action IN ('added', 'removed', 'confirmed', 'rejected', 'moved_in', 'moved_out')");
            table.HasCheckConstraint("ck_requirement_evidence_events_move",
                "(action IN ('moved_in', 'moved_out')) = (other_requirement_id IS NOT NULL)");
            table.HasCheckConstraint("ck_requirement_evidence_events_kind", "kind IN ('issue', 'pull_request', 'commit', 'release')");
            table.HasCheckConstraint("ck_requirement_evidence_events_label", "length(btrim(label)) > 0");
        });
        evidenceEvent.HasKey(x => x.Id);
        evidenceEvent.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        evidenceEvent.Property(x => x.RequirementId).HasColumnName("requirement_id");
        evidenceEvent.Property(x => x.EvidenceId).HasColumnName("evidence_id");
        evidenceEvent.Property(x => x.Action).HasColumnName("action");
        evidenceEvent.Property(x => x.Kind).HasColumnName("kind");
        evidenceEvent.Property(x => x.Label).HasColumnName("label");
        evidenceEvent.Property(x => x.Title).HasColumnName("title");
        evidenceEvent.Property(x => x.Actor).HasColumnName("actor");
        evidenceEvent.Property(x => x.OccurredAt).HasColumnName("occurred_at").HasDefaultValueSql("now()");
        evidenceEvent.Property(x => x.OtherRequirementId).HasColumnName("other_requirement_id");
        evidenceEvent.HasIndex(x => new { x.RequirementId, x.OccurredAt });
        evidenceEvent.HasOne<Requirement>().WithMany().HasForeignKey(x => x.RequirementId).OnDelete(DeleteBehavior.Restrict);
        evidenceEvent.HasOne<Requirement>().WithMany().HasForeignKey(x => x.OtherRequirementId).OnDelete(DeleteBehavior.Restrict);
        evidenceEvent.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.Actor).OnDelete(DeleteBehavior.Restrict);

        var suggestion = model.Entity<RequirementEvidenceSuggestion>();
        suggestion.ToTable("requirement_evidence_suggestions", table =>
        {
            table.HasCheckConstraint("ck_requirement_evidence_suggestions_status", "status IN ('pending', 'confirmed', 'rejected')");
            table.HasCheckConstraint("ck_requirement_evidence_suggestions_state", "state IN ('open', 'closed', 'merged')");
            table.HasCheckConstraint("ck_requirement_evidence_suggestions_number", "number > 0 AND repository_id > 0");
            table.HasCheckConstraint("ck_requirement_evidence_suggestions_decision",
                "(status = 'pending') = (decided_by IS NULL) AND (decided_by IS NULL) = (decided_at IS NULL)");
        });
        suggestion.HasKey(x => x.Id);
        suggestion.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        suggestion.Property(x => x.RequirementId).HasColumnName("requirement_id");
        suggestion.Property(x => x.RepositoryId).HasColumnName("repository_id");
        suggestion.Property(x => x.Number).HasColumnName("number");
        suggestion.Property(x => x.Title).HasColumnName("title");
        suggestion.Property(x => x.State).HasColumnName("state");
        suggestion.Property(x => x.Author).HasColumnName("author");
        suggestion.Property(x => x.Url).HasColumnName("url");
        suggestion.Property(x => x.Reference).HasColumnName("reference");
        suggestion.Property(x => x.Status).HasColumnName("status").HasDefaultValue("pending");
        suggestion.Property(x => x.FoundAt).HasColumnName("found_at").HasDefaultValueSql("now()");
        suggestion.Property(x => x.DecidedBy).HasColumnName("decided_by");
        suggestion.Property(x => x.DecidedAt).HasColumnName("decided_at");
        suggestion.HasIndex(x => new { x.RequirementId, x.RepositoryId, x.Number }).IsUnique();
        suggestion.HasOne<Requirement>().WithMany().HasForeignKey(x => x.RequirementId).OnDelete(DeleteBehavior.Restrict);
        suggestion.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.DecidedBy).OnDelete(DeleteBehavior.Restrict);

        var review = model.Entity<RequirementReview>();
        review.ToTable("requirement_reviews", table =>
        {
            table.HasCheckConstraint("ck_requirement_reviews_decision", "decision IN ('accepted', 'rejected', 'more_evidence')");
            table.HasCheckConstraint("ck_requirement_reviews_version", "requirement_version > 0");
            table.HasCheckConstraint("ck_requirement_reviews_criteria_version", "criteria_version IS NULL OR criteria_version > 0");
            // Rejecting or asking for more has to say why.
            table.HasCheckConstraint("ck_requirement_reviews_note", "decision = 'accepted' OR length(btrim(note)) > 0");
            table.HasCheckConstraint("ck_requirement_reviews_evidence", "jsonb_typeof(evidence) = 'array'");
        });
        review.HasKey(x => x.Id);
        review.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        review.Property(x => x.RequirementId).HasColumnName("requirement_id");
        review.Property(x => x.Decision).HasColumnName("decision");
        review.Property(x => x.Note).HasColumnName("note").HasDefaultValue("");
        review.Property(x => x.RequirementVersion).HasColumnName("requirement_version");
        review.Property(x => x.CriteriaVersion).HasColumnName("criteria_version");
        review.Property(x => x.Evidence).HasColumnName("evidence").HasColumnType("jsonb");
        review.Property(x => x.DecidedBy).HasColumnName("decided_by");
        review.Property(x => x.DecidedAt).HasColumnName("decided_at").HasDefaultValueSql("now()");
        review.HasIndex(x => new { x.RequirementId, x.DecidedAt });
        review.HasOne<Requirement>().WithMany().HasForeignKey(x => x.RequirementId).OnDelete(DeleteBehavior.Restrict);
        review.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.DecidedBy).OnDelete(DeleteBehavior.Restrict);

        var document = model.Entity<Document>();
        document.ToTable("documents", table =>
        {
            table.HasCheckConstraint("ck_documents_title", "length(btrim(title)) > 0");
            table.HasCheckConstraint("ck_documents_file_name", "length(btrim(file_name)) > 0");
            table.HasCheckConstraint("ck_documents_content_type",
                "content_type IN ('application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')");
            table.HasCheckConstraint("ck_documents_size", "size_bytes BETWEEN 1 AND 4194304");
        });
        document.HasKey(x => x.Id);
        document.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        document.Property(x => x.ProjectId).HasColumnName("project_id");
        document.Property(x => x.Title).HasColumnName("title");
        document.Property(x => x.FileName).HasColumnName("file_name");
        document.Property(x => x.ContentType).HasColumnName("content_type");
        document.Property(x => x.SizeBytes).HasColumnName("size_bytes");
        document.Property(x => x.UploadedBy).HasColumnName("uploaded_by");
        document.Property(x => x.UploadedAt).HasColumnName("uploaded_at").HasDefaultValueSql("now()");
        document.Property(x => x.ArchivedAt).HasColumnName("archived_at");
        document.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Restrict);
        document.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.UploadedBy).OnDelete(DeleteBehavior.Restrict);

        var content = model.Entity<DocumentContent>();
        content.ToTable("document_contents");
        content.HasKey(x => x.DocumentId);
        content.Property(x => x.DocumentId).HasColumnName("document_id");
        content.Property(x => x.Content).HasColumnName("content");
        content.HasOne<Document>().WithOne().HasForeignKey<DocumentContent>(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);

        var citation = model.Entity<RequirementDocument>();
        citation.ToTable("requirement_documents");
        citation.HasKey(x => new { x.RequirementId, x.DocumentId });
        citation.Property(x => x.RequirementId).HasColumnName("requirement_id");
        citation.Property(x => x.DocumentId).HasColumnName("document_id");
        citation.Property(x => x.LinkedBy).HasColumnName("linked_by");
        citation.Property(x => x.LinkedAt).HasColumnName("linked_at").HasDefaultValueSql("now()");
        citation.HasIndex(x => x.DocumentId);
        citation.HasOne<Requirement>().WithMany().HasForeignKey(x => x.RequirementId).OnDelete(DeleteBehavior.Restrict);
        citation.HasOne<Document>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);
        citation.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.LinkedBy).OnDelete(DeleteBehavior.Restrict);

        var followUp = model.Entity<RequirementFollowUp>();
        followUp.ToTable("requirement_follow_ups", table =>
            table.HasCheckConstraint("ck_requirement_follow_ups_distinct", "requirement_id <> original_requirement_id"));
        followUp.HasKey(x => new { x.RequirementId, x.OriginalRequirementId });
        followUp.Property(x => x.RequirementId).HasColumnName("requirement_id");
        followUp.Property(x => x.OriginalRequirementId).HasColumnName("original_requirement_id");
        followUp.Property(x => x.LinkedBy).HasColumnName("linked_by");
        followUp.Property(x => x.LinkedAt).HasColumnName("linked_at").HasDefaultValueSql("now()");
        followUp.HasIndex(x => x.OriginalRequirementId);
        followUp.HasOne<Requirement>().WithMany().HasForeignKey(x => x.RequirementId).OnDelete(DeleteBehavior.Restrict);
        followUp.HasOne<Requirement>().WithMany().HasForeignKey(x => x.OriginalRequirementId).OnDelete(DeleteBehavior.Restrict);
        followUp.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.LinkedBy).OnDelete(DeleteBehavior.Restrict);

        var followUpEvent = model.Entity<RequirementFollowUpEvent>();
        followUpEvent.ToTable("requirement_follow_up_events", table =>
        {
            table.HasCheckConstraint("ck_requirement_follow_up_events_action", "action IN ('added', 'removed')");
            table.HasCheckConstraint("ck_requirement_follow_up_events_distinct", "requirement_id <> original_requirement_id");
        });
        followUpEvent.HasKey(x => x.Id);
        followUpEvent.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        followUpEvent.Property(x => x.RequirementId).HasColumnName("requirement_id");
        followUpEvent.Property(x => x.OriginalRequirementId).HasColumnName("original_requirement_id");
        followUpEvent.Property(x => x.Action).HasColumnName("action");
        followUpEvent.Property(x => x.Actor).HasColumnName("actor");
        followUpEvent.Property(x => x.OccurredAt).HasColumnName("occurred_at").HasDefaultValueSql("now()");
        followUpEvent.HasIndex(x => x.RequirementId);
        followUpEvent.HasIndex(x => x.OriginalRequirementId);
        followUpEvent.HasOne<Requirement>().WithMany().HasForeignKey(x => x.RequirementId).OnDelete(DeleteBehavior.Restrict);
        followUpEvent.HasOne<Requirement>().WithMany().HasForeignKey(x => x.OriginalRequirementId).OnDelete(DeleteBehavior.Restrict);
        followUpEvent.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.Actor).OnDelete(DeleteBehavior.Restrict);

        var comment = model.Entity<RequirementComment>();
        comment.ToTable("requirement_comments", table =>
        {
            table.HasCheckConstraint("ck_requirement_comments_body", "char_length(body) <= 5000");
            table.HasCheckConstraint("ck_requirement_comments_deleted", "(deleted_at IS NULL) = (deleted_by IS NULL) AND (deleted_at IS NULL OR body = '')");
            table.HasCheckConstraint("ck_requirement_comments_parent", "parent_id IS NULL OR parent_id <> id");
        });
        comment.HasKey(x => x.Id);
        comment.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        comment.Property(x => x.RequirementId).HasColumnName("requirement_id");
        comment.Property(x => x.ParentId).HasColumnName("parent_id");
        comment.Property(x => x.AuthorId).HasColumnName("author_id");
        comment.Property(x => x.Body).HasColumnName("body");
        comment.Property(x => x.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("now()");
        comment.Property(x => x.EditedAt).HasColumnName("edited_at");
        comment.Property(x => x.DeletedAt).HasColumnName("deleted_at");
        comment.Property(x => x.DeletedBy).HasColumnName("deleted_by");
        comment.HasIndex(x => new { x.RequirementId, x.CreatedAt });
        comment.HasIndex(x => x.ParentId);
        comment.HasOne<Requirement>().WithMany().HasForeignKey(x => x.RequirementId).OnDelete(DeleteBehavior.Restrict);
        comment.HasOne<RequirementComment>().WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
        comment.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.AuthorId).OnDelete(DeleteBehavior.Restrict);
        comment.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.DeletedBy).OnDelete(DeleteBehavior.Restrict);

        var commentEvent = model.Entity<RequirementCommentEvent>();
        commentEvent.ToTable("requirement_comment_events", table =>
            table.HasCheckConstraint("ck_requirement_comment_events_action", "action IN ('created', 'edited', 'deleted')"));
        commentEvent.HasKey(x => x.Id);
        commentEvent.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        commentEvent.Property(x => x.RequirementId).HasColumnName("requirement_id");
        commentEvent.Property(x => x.CommentId).HasColumnName("comment_id");
        commentEvent.Property(x => x.Action).HasColumnName("action");
        commentEvent.Property(x => x.Actor).HasColumnName("actor");
        commentEvent.Property(x => x.OccurredAt).HasColumnName("occurred_at").HasDefaultValueSql("now()");
        commentEvent.HasIndex(x => x.RequirementId);
        commentEvent.HasIndex(x => x.CommentId);
        commentEvent.HasOne<Requirement>().WithMany().HasForeignKey(x => x.RequirementId).OnDelete(DeleteBehavior.Restrict);
        commentEvent.HasOne<RequirementComment>().WithMany().HasForeignKey(x => x.CommentId).OnDelete(DeleteBehavior.Restrict);
        commentEvent.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.Actor).OnDelete(DeleteBehavior.Restrict);

        var requirementEvent = model.Entity<RequirementEvent>();
        requirementEvent.ToTable("requirement_events", table =>
        {
            table.HasCheckConstraint("ck_requirement_events_action",
                "action IN ('created', 'edited', 'archived', 'restored', 'milestone_set', 'milestone_cleared')");
            table.HasCheckConstraint("ck_requirement_events_version", "version IS NULL OR version > 0");
            table.HasCheckConstraint("ck_requirement_events_changes",
                "changes IS NULL OR (action = 'edited' AND changes <@ ARRAY['title', 'description', 'criteria', 'documents']::text[])");
            table.HasCheckConstraint("ck_requirement_events_milestone", "(milestone IS NOT NULL) = (action = 'milestone_set')");
        });
        requirementEvent.HasKey(x => x.Id);
        requirementEvent.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        requirementEvent.Property(x => x.RequirementId).HasColumnName("requirement_id");
        requirementEvent.Property(x => x.Action).HasColumnName("action");
        requirementEvent.Property(x => x.Version).HasColumnName("version");
        requirementEvent.Property(x => x.Changes).HasColumnName("changes");
        requirementEvent.Property(x => x.Milestone).HasColumnName("milestone");
        requirementEvent.Property(x => x.Actor).HasColumnName("actor");
        requirementEvent.Property(x => x.OccurredAt).HasColumnName("occurred_at").HasDefaultValueSql("now()");
        requirementEvent.HasIndex(x => new { x.RequirementId, x.OccurredAt });
        requirementEvent.HasOne<Requirement>().WithMany().HasForeignKey(x => x.RequirementId).OnDelete(DeleteBehavior.Restrict);
        requirementEvent.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.Actor).OnDelete(DeleteBehavior.Restrict);
        var release = model.Entity<ProjectRelease>();
        release.ToTable("project_releases", table =>
        {
            table.HasCheckConstraint("ck_project_releases_environment", "char_length(environment) BETWEEN 1 AND 50 AND environment = btrim(environment)");
            table.HasCheckConstraint("ck_project_releases_sha", "sha ~ '^[0-9a-f]{40}$'");
            table.HasCheckConstraint("ck_project_releases_tag", "char_length(tag) BETWEEN 1 AND 255");
        });
        release.HasKey(x => x.Id);
        release.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        release.Property(x => x.ProjectId).HasColumnName("project_id");
        release.Property(x => x.RepositoryId).HasColumnName("repository_id");
        release.Property(x => x.Tag).HasColumnName("tag");
        release.Property(x => x.Name).HasColumnName("name");
        release.Property(x => x.Sha).HasColumnName("sha");
        release.Property(x => x.Url).HasColumnName("url");
        release.Property(x => x.Author).HasColumnName("author");
        release.Property(x => x.Prerelease).HasColumnName("prerelease");
        release.Property(x => x.PublishedAt).HasColumnName("published_at");
        release.Property(x => x.Environment).HasColumnName("environment");
        release.Property(x => x.DeployedOn).HasColumnName("deployed_on");
        release.Property(x => x.RecordedBy).HasColumnName("recorded_by");
        release.Property(x => x.RecordedAt).HasColumnName("recorded_at").HasDefaultValueSql("now()");
        release.Property(x => x.Contains).HasColumnName("contains");
        release.Property(x => x.ComparedAt).HasColumnName("compared_at");
        release.HasIndex(x => new { x.ProjectId, x.RepositoryId, x.Tag, x.Environment }).IsUnique();
        release.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Restrict);
        release.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.RecordedBy).OnDelete(DeleteBehavior.Restrict);
        var verification = model.Entity<ProjectVerification>();
        verification.ToTable("project_verifications", table =>
        {
            table.HasCheckConstraint("ck_project_verifications_workflow", "workflow ~ '^[A-Za-z0-9._-]{1,100}\\.ya?ml$'");
            table.HasCheckConstraint("ck_project_verifications_branch", "char_length(branch) BETWEEN 1 AND 255 AND branch !~ '\\s'");
        });
        verification.HasKey(x => x.ProjectId);
        verification.Property(x => x.ProjectId).HasColumnName("project_id");
        verification.Property(x => x.RepositoryId).HasColumnName("repository_id");
        verification.Property(x => x.Workflow).HasColumnName("workflow");
        verification.Property(x => x.Branch).HasColumnName("branch");
        verification.Property(x => x.ConfiguredBy).HasColumnName("configured_by");
        verification.Property(x => x.ConfiguredAt).HasColumnName("configured_at").HasDefaultValueSql("now()");
        verification.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Restrict);
        verification.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.ConfiguredBy).OnDelete(DeleteBehavior.Restrict);

        var run = model.Entity<VerificationRun>();
        run.ToTable("verification_runs", table =>
        {
            table.HasCheckConstraint("ck_verification_runs_status", "status IN ('requested', 'running', 'completed')");
            table.HasCheckConstraint("ck_verification_runs_result",
                "(status = 'completed') = (result IS NOT NULL) AND (result IS NULL OR result IN ('passed', 'failed', 'cancelled', 'skipped', 'neutral', 'not_started'))");
        });
        run.HasKey(x => x.Id);
        run.Property(x => x.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        run.Property(x => x.RequirementId).HasColumnName("requirement_id");
        run.Property(x => x.RepositoryId).HasColumnName("repository_id");
        run.Property(x => x.Workflow).HasColumnName("workflow");
        run.Property(x => x.Branch).HasColumnName("branch");
        run.Property(x => x.Status).HasColumnName("status");
        run.Property(x => x.Result).HasColumnName("result");
        run.Property(x => x.GitHubRunId).HasColumnName("github_run_id");
        run.Property(x => x.Url).HasColumnName("url");
        run.Property(x => x.RequestedBy).HasColumnName("requested_by");
        run.Property(x => x.RequestedAt).HasColumnName("requested_at").HasDefaultValueSql("now()");
        run.Property(x => x.StartedAt).HasColumnName("started_at");
        run.Property(x => x.CompletedAt).HasColumnName("completed_at");
        run.Property(x => x.CheckedAt).HasColumnName("checked_at");
        run.HasIndex(x => new { x.RequirementId, x.RequestedAt });
        // A workflow_run delivery finds the repository's unfinished runs (ADR-093).
        run.HasIndex(x => new { x.RepositoryId, x.Status });
        run.HasOne<Requirement>().WithMany().HasForeignKey(x => x.RequirementId).OnDelete(DeleteBehavior.Restrict);
        run.HasOne<AuthUser>().WithMany().HasForeignKey(x => x.RequestedBy).OnDelete(DeleteBehavior.Restrict);
    }
}
