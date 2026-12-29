-- Optional migration in the existing owner AUTH_DB. No changes to existing tables.
CREATE TABLE IF NOT EXISTS jonaxi_webpush_subscription (
 slot INTEGER PRIMARY KEY CHECK(slot=1),
 endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS jonaxi_webpush_event (
 agent TEXT NOT NULL CHECK(agent IN ('axi','oni')),
 id TEXT NOT NULL, nonce TEXT NOT NULL, created_at INTEGER NOT NULL,
 outcome TEXT NOT NULL DEFAULT 'claimed',
 PRIMARY KEY(agent,id), UNIQUE(agent,nonce)
);

-- Server-only immutable P-256 key, generated on explicit owner preparation.
CREATE TABLE IF NOT EXISTS jonaxi_webpush_key (slot INTEGER PRIMARY KEY CHECK(slot=1), private_jwk TEXT NOT NULL);
