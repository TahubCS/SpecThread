START TRANSACTION;
DROP TABLE public.repository_sync_events;

DELETE FROM "__EFMigrationsHistory"
WHERE "MigrationId" = '20261201175702_RepositorySyncEvents';

COMMIT;
