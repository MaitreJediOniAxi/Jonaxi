-- Candidate only. Apply to the private ACTION_FEEDBACK_DB only after explicit owner/audience/scope review. No deployed migration.
CREATE TABLE IF NOT EXISTS received_pdf_registry (
 owner_scope TEXT NOT NULL, mail_key TEXT NOT NULL, part_key TEXT NOT NULL,
 attempt TEXT NOT NULL UNIQUE, name_sha TEXT NOT NULL, content_sha TEXT NOT NULL,
 bytes INTEGER NOT NULL CHECK(bytes>5 AND bytes<=5242880), message_date_sha TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('reserved','uncertain','verified')),
 block_id TEXT, created_at INTEGER NOT NULL, changed_at INTEGER NOT NULL,
 PRIMARY KEY(owner_scope,mail_key,part_key), UNIQUE(owner_scope,mail_key,name_sha), UNIQUE(owner_scope,block_id),
 CHECK((state='verified' AND block_id IS NOT NULL) OR (state IN ('reserved','uncertain') AND block_id IS NULL))
);
