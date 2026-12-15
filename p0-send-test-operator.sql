-- Dedicated TEST database only. Never copy or join the application login tables.
CREATE TABLE IF NOT EXISTS council_new_send_operator (
 digest TEXT PRIMARY KEY NOT NULL CHECK(length(digest)=64 AND digest NOT GLOB '*[^0-9a-f]*'),
 issued_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL CHECK(expires_at>issued_at AND expires_at<=issued_at+300)
);
