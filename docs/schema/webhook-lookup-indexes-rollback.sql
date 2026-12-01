START TRANSACTION;
DROP INDEX public."IX_verification_runs_repository_id_status";

DROP INDEX public."IX_requirement_evidence_repository_id_merge_sha";

DROP INDEX public."IX_requirement_evidence_repository_id_number";

DROP INDEX public."IX_requirement_evidence_repository_id_sha";

DROP INDEX public."IX_requirement_evidence_repository_id_tag";

DROP INDEX public."IX_project_repositories_repository_id";

DELETE FROM "__EFMigrationsHistory"
WHERE "MigrationId" = '20261201070318_WebhookLookupIndexes';

COMMIT;
