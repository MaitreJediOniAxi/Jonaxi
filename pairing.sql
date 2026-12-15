-- Optional migration for the isolated JONAXI TEST grants database only.
CREATE TABLE council_test_pair_approvals (
 fingerprint TEXT PRIMARY KEY CHECK(length(fingerprint)=64 AND fingerprint NOT GLOB '*[^0-9a-f]*'),
 approved_at INTEGER NOT NULL,
 pending_until INTEGER NOT NULL CHECK(pending_until>approved_at AND pending_until<=approved_at+600),
 consumed_at INTEGER,
 verified_credential_digest TEXT,
 CHECK((consumed_at IS NULL AND verified_credential_digest IS NULL) OR
       (consumed_at>=approved_at AND consumed_at<pending_until AND
        length(verified_credential_digest)=64 AND verified_credential_digest NOT GLOB '*[^0-9a-f]*'))
);
CREATE TRIGGER council_test_pair_consume
 AFTER UPDATE OF consumed_at ON council_test_pair_approvals
 WHEN OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL
 BEGIN
  INSERT INTO council_test_enrollments(credential_digest,action_id,member_id,expires_at,revoked)
   VALUES(NEW.verified_credential_digest,'ACT-RECETTE-IPHONE-CONSEIL-P0-20261215','maitre-jedi',NEW.consumed_at+600,0);
 END;
