-- Dedicated private database. Applying the schema does not activate the route.
CREATE TABLE IF NOT EXISTS action_feedback_locks (
 revision TEXT PRIMARY KEY NOT NULL,
 action_id TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('busy','stale','attached','done','verify','blocked')),
 receipt_id TEXT
);
