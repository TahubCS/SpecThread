START TRANSACTION;
CREATE TABLE public.project_events (
    id uuid NOT NULL DEFAULT (gen_random_uuid()),
    project_id uuid NOT NULL,
    action text NOT NULL,
    actor text NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    old_name character varying(200),
    new_name character varying(200),
    repository text,
    CONSTRAINT "PK_project_events" PRIMARY KEY (id),
    CONSTRAINT ck_project_events_action CHECK (action IN ('created', 'renamed', 'archived', 'restored', 'connected', 'disconnected')),
    CONSTRAINT ck_project_events_names CHECK ((old_name IS NOT NULL) = (action = 'renamed') AND (new_name IS NOT NULL) = (action = 'renamed') AND (old_name IS NULL OR (length(btrim(old_name)) > 0 AND length(btrim(new_name)) > 0 AND old_name <> new_name))),
    CONSTRAINT ck_project_events_repository CHECK ((repository IS NOT NULL) = (action IN ('connected', 'disconnected')) AND (repository IS NULL OR length(btrim(repository)) > 0)),
    CONSTRAINT "FK_project_events_projects_project_id" FOREIGN KEY (project_id) REFERENCES public.projects (id) ON DELETE RESTRICT,
    CONSTRAINT "FK_project_events_user_actor" FOREIGN KEY (actor) REFERENCES public."user" (id) ON DELETE RESTRICT
);

CREATE INDEX "IX_project_events_actor" ON public.project_events (actor);

CREATE INDEX "IX_project_events_project_id_occurred_at_id" ON public.project_events (project_id, occurred_at, id);

ALTER TABLE public."project_events" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."project_events" FROM PUBLIC;
DO $security$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public."project_events" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public."project_events" FROM authenticated;
  END IF;
END $security$;

INSERT INTO public.project_events (project_id, action, actor, occurred_at)
SELECT id, 'created', owner_user_id, created_at FROM public.projects;
INSERT INTO public.project_events (project_id, action, actor, occurred_at, repository)
SELECT project_id, 'connected', connected_by, connected_at, owner || '/' || name
FROM public.project_repositories;

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261201020723_ProjectEvents', '10.0.12');

COMMIT;
