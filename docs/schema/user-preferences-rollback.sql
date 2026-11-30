START TRANSACTION;
DROP TABLE public.user_preferences;

DELETE FROM "__EFMigrationsHistory"
WHERE "MigrationId" = '20261130024431_UserPreferences';

COMMIT;

