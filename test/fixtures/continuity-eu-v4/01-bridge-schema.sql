-- LOCAL OFF additive candidate, applied only AFTER V4 candidate in fixture.
-- No actual signer key, principal, authority, grant or receipt installed.
CREATE TABLE jc_axi_key_epoch_v1(
 epoch INTEGER NOT NULL PRIMARY KEY CHECK(typeof(epoch)='integer' AND epoch>0),
 active INTEGER NOT NULL CHECK(typeof(active)='integer' AND active IN(0,1))
) WITHOUT ROWID;
CREATE TRIGGER jc_axi_epoch_insert_v1 BEFORE INSERT ON jc_axi_key_epoch_v1
WHEN NEW.active IS NOT 1 OR EXISTS(SELECT 1 FROM jc_axi_key_epoch_v1 WHERE epoch=NEW.epoch OR active=1)
BEGIN SELECT RAISE(ABORT,'key epoch denied'); END;
CREATE TRIGGER jc_axi_epoch_update_v1 BEFORE UPDATE ON jc_axi_key_epoch_v1
WHEN NEW.epoch IS NOT OLD.epoch OR OLD.active IS NOT 1 OR NEW.active IS NOT 0
BEGIN SELECT RAISE(ABORT,'key epoch immutable'); END;
CREATE TRIGGER jc_axi_epoch_delete_v1 BEFORE DELETE ON jc_axi_key_epoch_v1 BEGIN SELECT RAISE(ABORT,'key epoch immutable'); END;
CREATE TABLE jc_axi_nonce_v1(
 nonce_hash TEXT NOT NULL PRIMARY KEY CHECK(typeof(nonce_hash)='text' AND length(nonce_hash)=64 AND length(CAST(nonce_hash AS BLOB))=64 AND nonce_hash NOT GLOB '*[^0-9a-f]*'),
 epoch INTEGER NOT NULL CHECK(typeof(epoch)='integer' AND epoch>0),
 stamp_ms INTEGER NOT NULL CHECK(typeof(stamp_ms)='integer' AND stamp_ms>0),
 event_ref TEXT NOT NULL CHECK(typeof(event_ref)='text' AND length(event_ref)=71 AND length(CAST(event_ref AS BLOB))=71 AND substr(event_ref,1,7)='RUN-V4-' AND substr(event_ref,8) NOT GLOB '*[^0-9A-F]*'),
 proof_ref TEXT NOT NULL CHECK(typeof(proof_ref)='text' AND length(proof_ref)=85 AND length(CAST(proof_ref AS BLOB))=85 AND substr(proof_ref,1,21)='PROOF-V4-AXI-ROUTINE-' AND substr(proof_ref,22) NOT GLOB '*[^0-9A-F]*'),
 stream TEXT NOT NULL CHECK(typeof(stream)='text' AND stream IN ('mail','projects','conseil','drive')),
 terminal_at TEXT NOT NULL CHECK(typeof(terminal_at)='text' AND length(terminal_at)=24 AND length(CAST(terminal_at AS BLOB))=24 AND strftime('%Y-%m-%dT%H:%M:%fZ',terminal_at) IS terminal_at),
 digest TEXT NOT NULL CHECK(typeof(digest)='text' AND length(digest)=64 AND length(CAST(digest AS BLOB))=64 AND digest NOT GLOB '*[^0-9a-f]*'),
 provenance TEXT NOT NULL CHECK(provenance IS 'axi-coordinator-verified'),
 completed INTEGER NOT NULL CHECK(typeof(completed)='integer' AND completed IN (0,1))
);
CREATE TRIGGER jc_axi_nonce_insert_v1 BEFORE INSERT ON jc_axi_nonce_v1
WHEN NEW.completed IS NOT 0 OR EXISTS(SELECT 1 FROM jc_axi_nonce_v1 WHERE nonce_hash=NEW.nonce_hash)
 OR NOT EXISTS(SELECT 1 FROM jc_axi_key_epoch_v1 WHERE epoch=NEW.epoch AND active=1)
 OR NEW.stamp_ms+30000<=CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER)
 OR NEW.stamp_ms>CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER)+2000
BEGIN SELECT RAISE(ABORT,'nonce denied'); END;
-- Last operation in same transaction confirms exact receipt, current authority and freshness.
-- A newly created grant/receipt cannot survive a denied completion.
CREATE TRIGGER jc_axi_nonce_complete_v1 BEFORE UPDATE ON jc_axi_nonce_v1
WHEN OLD.completed IS NOT 0 OR NEW.completed IS NOT 1
 OR NEW.nonce_hash IS NOT OLD.nonce_hash OR NEW.epoch IS NOT OLD.epoch OR NEW.stamp_ms IS NOT OLD.stamp_ms OR NEW.event_ref IS NOT OLD.event_ref OR NEW.proof_ref IS NOT OLD.proof_ref OR NEW.stream IS NOT OLD.stream OR NEW.terminal_at IS NOT OLD.terminal_at OR NEW.digest IS NOT OLD.digest OR NEW.provenance IS NOT OLD.provenance
 OR NOT EXISTS(SELECT 1 FROM jc_axi_key_epoch_v1 WHERE epoch=NEW.epoch AND active=1)
 OR NEW.stamp_ms+30000<=CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER)
 OR NOT EXISTS(SELECT 1 FROM jonaxi_continuity_receipts_v4 r JOIN jonaxi_continuity_grants_v4 g ON g.event_ref=r.event_ref
 WHERE r.event_ref=NEW.event_ref AND r.proof_ref=NEW.proof_ref AND r.stream=NEW.stream AND r.digest=NEW.digest AND json_extract(r.payload,'$.observedAt') IS NEW.terminal_at AND r.recorded_at>=NEW.terminal_at
 AND g.proof_ref=r.proof_ref AND g.stream=r.stream AND g.digest=r.digest AND g.revoked=0)
BEGIN SELECT RAISE(ABORT,'nonce completion denied'); END;
CREATE TRIGGER jc_axi_nonce_delete_v1 BEFORE DELETE ON jc_axi_nonce_v1 BEGIN SELECT RAISE(ABORT,'nonce immutable'); END;
