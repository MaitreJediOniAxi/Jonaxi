CREATE TABLE IF NOT EXISTS jonaxi_mail_state_v2 (
 request_id TEXT PRIMARY KEY, target TEXT NOT NULL, epoch TEXT NOT NULL, payload TEXT NOT NULL,
 direction TEXT NOT NULL CHECK(direction IN ('read','unread')),
 expected_read INTEGER NOT NULL CHECK(expected_read IN(0,1)),
 desired_read INTEGER NOT NULL CHECK(desired_read IN(0,1)),
 mode TEXT NOT NULL CHECK(mode IN ('qualification','active')),
 state TEXT NOT NULL CHECK(state IN ('requested','claimed','confirmed','failed','uncertain')),
 created INTEGER NOT NULL, expires INTEGER NOT NULL, claim_hash TEXT, claim_until INTEGER, receipt TEXT,
 CHECK((direction='read' AND expected_read=0 AND desired_read=1) OR (direction='unread' AND expected_read=1 AND desired_read=0)),
 UNIQUE(target,epoch)
);
CREATE INDEX IF NOT EXISTS jonaxi_mail_state_v2_target ON jonaxi_mail_state_v2(target,state);
CREATE UNIQUE INDEX IF NOT EXISTS jonaxi_mail_state_v2_one_qualification ON jonaxi_mail_state_v2(direction) WHERE mode='qualification';
