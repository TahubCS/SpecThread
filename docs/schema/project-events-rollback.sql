START TRANSACTION;
DROP TABLE public.project_events;

DELETE FROM "__EFMigrationsHistory"
WHERE "MigrationId" = '20261201020723_ProjectEvents';

COMMIT;
