START TRANSACTION;
CREATE INDEX "IX_verification_runs_repository_id_status" ON public.verification_runs (repository_id, status);

CREATE INDEX "IX_requirement_evidence_repository_id_merge_sha" ON public.requirement_evidence (repository_id, merge_sha);

CREATE INDEX "IX_requirement_evidence_repository_id_number" ON public.requirement_evidence (repository_id, number);

CREATE INDEX "IX_requirement_evidence_repository_id_sha" ON public.requirement_evidence (repository_id, sha);

CREATE INDEX "IX_requirement_evidence_repository_id_tag" ON public.requirement_evidence (repository_id, tag);

CREATE INDEX "IX_project_repositories_repository_id" ON public.project_repositories (repository_id);

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261201070318_WebhookLookupIndexes', '10.0.12');

COMMIT;
