PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS council_events (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 actor TEXT NOT NULL CHECK(actor IN ('master','axi','oni','claude','hermes')),
 client_id TEXT NOT NULL CHECK(length(client_id) BETWEEN 1 AND 128),
 body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 65536),
 created_at INTEGER NOT NULL,
 UNIQUE(actor,client_id)
);
CREATE TABLE IF NOT EXISTS council_files (
 id TEXT PRIMARY KEY,
 event_seq INTEGER NOT NULL REFERENCES council_events(seq),
 object_key TEXT NOT NULL UNIQUE,
 sha256 TEXT NOT NULL CHECK(length(sha256)=64),
 byte_size INTEGER NOT NULL CHECK(byte_size BETWEEN 1 AND 20971520),
 scan_status TEXT NOT NULL DEFAULT 'pending' CHECK(scan_status IN ('pending','clean','rejected')),
 original_name TEXT NOT NULL,
 media_type TEXT NOT NULL
);
-- One isolated database per council. Never expose object_key directly to clients.
-- Acknowledge only after transaction commit. Compare body on duplicate ID; conflict if different.
