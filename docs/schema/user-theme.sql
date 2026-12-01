START TRANSACTION;
ALTER TABLE public.user_preferences ADD theme text NOT NULL DEFAULT 'light';

ALTER TABLE public.user_preferences ADD CONSTRAINT ck_user_preferences_theme CHECK (theme IN ('light', 'dark', 'system'));

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261201073007_UserTheme', '10.0.12');

COMMIT;
