-- Deadline extensions are simplified to be student-wide (apply to all assignments).
-- Keep one live extension per student by retaining the latest-granted active row.

DELETE FROM deadline_extensions de
USING deadline_extensions newer
WHERE de.student_id = newer.student_id
  AND de.revoked_at IS NULL
  AND newer.revoked_at IS NULL
  AND (newer.granted_at > de.granted_at OR (newer.granted_at = de.granted_at AND newer.id > de.id));

DROP INDEX IF EXISTS deadline_extensions_active_key;

ALTER TABLE deadline_extensions DROP COLUMN IF EXISTS assignment_id;

CREATE UNIQUE INDEX deadline_extensions_active_student_key
	ON deadline_extensions (student_id) WHERE revoked_at IS NULL;

COMMENT ON TABLE deadline_extensions IS
	'Student-wide deadline extensions. Every extension records who granted it and why. Revocation is soft so the record survives.';
