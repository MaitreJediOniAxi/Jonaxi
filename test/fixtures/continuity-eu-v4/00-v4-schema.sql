-- LOCAL V4 ONLY. No ALTER of V2/V3 and no real grant insertion.
-- Grant arbiter must share this database/linearization domain; no tokens or identities stored.
CREATE TABLE jonaxi_continuity_grants_v4(
 event_ref TEXT NOT NULL PRIMARY KEY CHECK(typeof(event_ref)='text' AND length(event_ref)=71 AND length(CAST(event_ref AS BLOB))=71 AND substr(event_ref,1,7)='RUN-V4-' AND substr(event_ref,8) NOT GLOB '*[^0-9A-F]*'),
 proof_ref TEXT NOT NULL UNIQUE CHECK(typeof(proof_ref)='text' AND length(proof_ref)=85 AND length(CAST(proof_ref AS BLOB))=85 AND substr(proof_ref,1,21)='PROOF-V4-AXI-ROUTINE-' AND substr(proof_ref,22) NOT GLOB '*[^0-9A-F]*'),
 stream TEXT NOT NULL CHECK(typeof(stream)='text' AND stream IN ('mail','projects','conseil','drive')),
 digest TEXT NOT NULL CHECK(typeof(digest)='text' AND length(digest)=64 AND length(CAST(digest AS BLOB))=64 AND digest NOT GLOB '*[^0-9a-f]*'),
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision>0),
 expires_ms INTEGER NOT NULL CHECK(typeof(expires_ms)='integer' AND expires_ms>0),
 revoked INTEGER NOT NULL DEFAULT 0 CHECK(typeof(revoked)='integer' AND revoked IN(0,1))
);
-- SQLite 'now' evaluated in the INSERT statement itself, not before a prior network read.
CREATE TRIGGER jc_grant_insert_v4 BEFORE INSERT ON jonaxi_continuity_grants_v4
WHEN NEW.revision IS NOT 1 OR NEW.revoked IS NOT 0 OR NEW.expires_ms<=CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER)
 OR NEW.expires_ms>CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER)+120000
 OR EXISTS(SELECT 1 FROM jonaxi_continuity_grants_v4 WHERE event_ref=NEW.event_ref OR proof_ref=NEW.proof_ref)
BEGIN SELECT RAISE(ABORT,'grant insert denied'); END;
CREATE TRIGGER jc_grant_update_v4 BEFORE UPDATE ON jonaxi_continuity_grants_v4
WHEN OLD.revoked IS NOT 0 OR NEW.event_ref IS NOT OLD.event_ref OR NEW.proof_ref IS NOT OLD.proof_ref OR NEW.stream IS NOT OLD.stream OR NEW.digest IS NOT OLD.digest OR NEW.revision IS NOT (OLD.revision+1)
 OR (NEW.revoked IS 0 AND (NEW.expires_ms<=CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER)
 OR NEW.expires_ms>CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER)+120000))
BEGIN SELECT RAISE(ABORT,'grant update denied'); END;
CREATE TRIGGER jc_grant_delete_v4 BEFORE DELETE ON jonaxi_continuity_grants_v4 BEGIN SELECT RAISE(ABORT,'grant binding immutable'); END;
CREATE TABLE jonaxi_continuity_receipts_v4(
 seq INTEGER PRIMARY KEY AUTOINCREMENT CHECK(seq>0),
 stream TEXT NOT NULL CHECK(typeof(stream)='text' AND stream IN ('mail','projects','conseil','drive')),
 event_ref TEXT NOT NULL UNIQUE CHECK(typeof(event_ref)='text' AND length(event_ref)=71 AND length(CAST(event_ref AS BLOB))=71 AND substr(event_ref,1,7)='RUN-V4-' AND substr(event_ref,8) NOT GLOB '*[^0-9A-F]*'),
 proof_ref TEXT NOT NULL UNIQUE CHECK(typeof(proof_ref)='text' AND length(proof_ref)=85 AND length(CAST(proof_ref AS BLOB))=85 AND substr(proof_ref,1,21)='PROOF-V4-AXI-ROUTINE-' AND substr(proof_ref,22) NOT GLOB '*[^0-9A-F]*'),
 grant_revision INTEGER NOT NULL CHECK(typeof(grant_revision)='integer' AND grant_revision>0),
 grant_expires_ms INTEGER NOT NULL CHECK(typeof(grant_expires_ms)='integer' AND grant_expires_ms>0),
 recorded_at TEXT NOT NULL CHECK(typeof(recorded_at)='text' AND length(recorded_at)=24 AND length(CAST(recorded_at AS BLOB))=24 AND strftime('%Y-%m-%dT%H:%M:%fZ',recorded_at) IS recorded_at),
 payload TEXT NOT NULL CHECK(typeof(payload)='text' AND length(CAST(payload AS BLOB))<=4096 AND json_valid(payload)),
 digest TEXT NOT NULL CHECK(typeof(digest)='text' AND length(digest)=64 AND length(CAST(digest AS BLOB))=64 AND digest NOT GLOB '*[^0-9a-f]*'),
 CHECK(json_extract(payload,'$.stream') IS stream AND json_extract(payload,'$.eventRef') IS event_ref AND json_extract(payload,'$.proofRef') IS proof_ref)
);
CREATE INDEX jc_receipts_stream_seq_v4 ON jonaxi_continuity_receipts_v4(stream,seq);
CREATE TRIGGER jc_receipt_insert_v4 BEFORE INSERT ON jonaxi_continuity_receipts_v4
WHEN EXISTS(SELECT 1 FROM jonaxi_continuity_receipts_v4 WHERE seq=NEW.seq OR event_ref=NEW.event_ref OR proof_ref=NEW.proof_ref)
 OR NOT EXISTS(SELECT 1 FROM jonaxi_continuity_grants_v4 g WHERE g.event_ref=NEW.event_ref AND g.proof_ref=NEW.proof_ref AND g.stream=NEW.stream AND g.digest=NEW.digest AND g.revision=NEW.grant_revision AND g.expires_ms=NEW.grant_expires_ms AND g.revoked=0
 AND g.expires_ms>CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER))
BEGIN SELECT RAISE(ABORT,'receipt insert denied'); END;
CREATE TRIGGER jc_receipt_update_v4 BEFORE UPDATE ON jonaxi_continuity_receipts_v4 BEGIN SELECT RAISE(ABORT,'immutable receipt'); END;
CREATE TRIGGER jc_receipt_delete_v4 BEFORE DELETE ON jonaxi_continuity_receipts_v4 BEGIN SELECT RAISE(ABORT,'immutable receipt'); END;
