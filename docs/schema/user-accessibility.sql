START TRANSACTION;
ALTER TABLE public.user_preferences ADD reduce_motion text NOT NULL DEFAULT 'system';

ALTER TABLE public.user_preferences ADD text_size text NOT NULL DEFAULT 'default';

ALTER TABLE public.user_preferences ADD underline_links boolean NOT NULL DEFAULT FALSE;

ALTER TABLE public.user_preferences ADD CONSTRAINT ck_user_preferences_reduce_motion CHECK (reduce_motion IN ('system', 'always', 'never'));

ALTER TABLE public.user_preferences ADD CONSTRAINT ck_user_preferences_text_size CHECK (text_size IN ('default', 'large', 'larger'));

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261201073156_UserAccessibility', '10.0.12');

COMMIT;
