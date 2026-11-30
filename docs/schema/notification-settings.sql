START TRANSACTION;
CREATE TABLE public.notification_settings (
    user_id text NOT NULL,
    comment_emails boolean NOT NULL,
    updated_at timestamp with time zone NOT NULL DEFAULT (now()),
    CONSTRAINT "PK_notification_settings" PRIMARY KEY (user_id),
    CONSTRAINT "FK_notification_settings_user_user_id" FOREIGN KEY (user_id) REFERENCES public."user" (id) ON DELETE CASCADE
);

ALTER TABLE public."notification_settings" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."notification_settings" FROM PUBLIC;
DO $security$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public."notification_settings" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public."notification_settings" FROM authenticated;
  END IF;
END $security$;

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261130173437_NotificationSettings', '10.0.12');

COMMIT;

