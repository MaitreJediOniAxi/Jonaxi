-- Additive, execute only for the existing verified production owner.
-- This preserves the only existing passkey without exporting its identifier.
CREATE TABLE IF NOT EXISTS council_live_owner_credential (
  slot INTEGER PRIMARY KEY CHECK(slot=1),
  credential_id TEXT NOT NULL UNIQUE
);
INSERT OR IGNORE INTO council_live_owner_credential(slot,credential_id)
 SELECT 1,id FROM passkeys WHERE (SELECT COUNT(*) FROM passkeys)=1;
