START TRANSACTION;
CREATE TABLE public.user_preferences (
    user_id text NOT NULL,
    time_zone text NOT NULL DEFAULT 'UTC',
    start_page text NOT NULL DEFAULT 'dashboard',
    start_team_id uuid,
    show_archived_requirements boolean NOT NULL DEFAULT FALSE,
    updated_at timestamp with time zone NOT NULL DEFAULT (now()),
    CONSTRAINT "PK_user_preferences" PRIMARY KEY (user_id),
    CONSTRAINT ck_user_preferences_start_page CHECK (start_page IN ('dashboard', 'projects', 'team') AND (start_page = 'team') = (start_team_id IS NOT NULL)),
    CONSTRAINT ck_user_preferences_time_zone CHECK (length(time_zone) BETWEEN 1 AND 64),
    CONSTRAINT "FK_user_preferences_teams_start_team_id" FOREIGN KEY (start_team_id) REFERENCES public.teams (id) ON DELETE RESTRICT,
    CONSTRAINT "FK_user_preferences_user_user_id" FOREIGN KEY (user_id) REFERENCES public."user" (id) ON DELETE CASCADE
);

CREATE INDEX "IX_user_preferences_start_team_id" ON public.user_preferences (start_team_id);

ALTER TABLE public."user_preferences" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."user_preferences" FROM PUBLIC;
DO $security$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public."user_preferences" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public."user_preferences" FROM authenticated;
  END IF;
END $security$;

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261130024431_UserPreferences', '10.0.12');

COMMIT;

