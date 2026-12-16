-- Additive, Conseil-only; apply to the authorized production authentication database only at release.
CREATE TABLE IF NOT EXISTS council_live_owner_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL
);
