START TRANSACTION;
DROP TABLE public.notification_settings;

DELETE FROM "__EFMigrationsHistory"
WHERE "MigrationId" = '20261130173437_NotificationSettings';

COMMIT;

