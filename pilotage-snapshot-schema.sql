-- Additive, dedicated owner projection. No changes to authentication tables.
CREATE TABLE IF NOT EXISTS jonaxi_pilotage_snapshot (
 id INTEGER PRIMARY KEY CHECK(id=1),
 owner_scope TEXT NOT NULL CHECK(length(owner_scope)=64),
 at INTEGER NOT NULL,
 read_started_at INTEGER NOT NULL,
 revoked_at INTEGER NOT NULL,
 plan TEXT NOT NULL
);
