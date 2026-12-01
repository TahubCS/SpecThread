START TRANSACTION;
CREATE TABLE public.repository_sync_events (
    id uuid NOT NULL DEFAULT (gen_random_uuid()),
    project_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    kind character varying(30) NOT NULL,
    github_event character varying(30),
    requirement_id uuid,
    result character varying(20) NOT NULL,
    refreshes integer,
    failure character varying(30),
    CONSTRAINT "PK_repository_sync_events" PRIMARY KEY (id),
    CONSTRAINT ck_repository_sync_events_kind CHECK (kind IN ('delivery', 'refresh', 'verification_refresh')),
    CONSTRAINT ck_repository_sync_events_result CHECK ((kind = 'delivery' AND result IN ('received', 'queued', 'dropped')) OR (kind <> 'delivery' AND result IN ('saved', 'failed'))),
    CONSTRAINT ck_repository_sync_events_shape CHECK ((kind = 'delivery') = (github_event IS NOT NULL AND refreshes IS NOT NULL AND requirement_id IS NULL) AND (refreshes IS NULL OR refreshes >= 0) AND ((failure IS NOT NULL) = (result = 'failed'))),
    CONSTRAINT "FK_repository_sync_events_projects_project_id" FOREIGN KEY (project_id) REFERENCES public.projects (id) ON DELETE RESTRICT,
    CONSTRAINT "FK_repository_sync_events_requirements_requirement_id" FOREIGN KEY (requirement_id) REFERENCES public.requirements (id) ON DELETE RESTRICT
);

CREATE INDEX "IX_repository_sync_events_project_id_occurred_at_id" ON public.repository_sync_events (project_id, occurred_at, id);

CREATE INDEX "IX_repository_sync_events_requirement_id" ON public.repository_sync_events (requirement_id);

ALTER TABLE public."repository_sync_events" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."repository_sync_events" FROM PUBLIC;
DO $security$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public."repository_sync_events" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public."repository_sync_events" FROM authenticated;
  END IF;
END $security$;

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261201175702_RepositorySyncEvents', '10.0.12');

COMMIT;
