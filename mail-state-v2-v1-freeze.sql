-- FUTURE AUTHORIZED CUTOVER ONLY. Installation inert until explicit seal INSERT.
CREATE TABLE jonaxi_mail_v1_freeze (id INTEGER PRIMARY KEY CHECK(id=1), proof_ref TEXT NOT NULL CHECK(length(proof_ref) BETWEEN 8 AND 160), frozen_at INTEGER NOT NULL DEFAULT (CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER)));
CREATE TRIGGER jonaxi_mail_v1_frozen_insert BEFORE INSERT ON jonaxi_mail_read_v1 WHEN EXISTS (SELECT 1 FROM jonaxi_mail_v1_freeze WHERE id=1) BEGIN SELECT RAISE(ABORT,'V1 frozen'); END;
CREATE TRIGGER jonaxi_mail_v1_frozen_update BEFORE UPDATE ON jonaxi_mail_read_v1 WHEN EXISTS (SELECT 1 FROM jonaxi_mail_v1_freeze WHERE id=1) BEGIN SELECT RAISE(ABORT,'V1 frozen'); END;
CREATE TRIGGER jonaxi_mail_v1_frozen_delete BEFORE DELETE ON jonaxi_mail_read_v1 WHEN EXISTS (SELECT 1 FROM jonaxi_mail_v1_freeze WHERE id=1) BEGIN SELECT RAISE(ABORT,'V1 frozen'); END;
CREATE TRIGGER jonaxi_mail_v1_seal_insert BEFORE INSERT ON jonaxi_mail_v1_freeze WHEN EXISTS (SELECT 1 FROM jonaxi_mail_v1_freeze) OR EXISTS (SELECT 1 FROM jonaxi_mail_read_v1 WHERE state IS NULL OR state NOT IN ('confirmed','failed')) OR NEW.frozen_at<>(CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER)) BEGIN SELECT RAISE(ABORT,'V1 seal refused'); END;
CREATE TRIGGER jonaxi_mail_v1_seal_update BEFORE UPDATE ON jonaxi_mail_v1_freeze BEGIN SELECT RAISE(ABORT,'V1 seal immutable'); END;
CREATE TRIGGER jonaxi_mail_v1_seal_delete BEFORE DELETE ON jonaxi_mail_v1_freeze BEGIN SELECT RAISE(ABORT,'V1 seal immutable'); END;
-- After separate evidence of stopped V1 dispatch/subscription, operator inserts id=1 and actual proof_ref only.
