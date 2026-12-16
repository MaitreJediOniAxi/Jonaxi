-- Optional operator step. Execute only after the owner has authorized this
-- exact iPhone TEST run. Only use the isolated TEST grants database.
-- A previously verified pairing identifies the same device but never
-- restores its old action or login session. Zero/multiple candidates -> no row.
WITH prior AS (
  SELECT DISTINCT p.verified_credential_digest AS digest
    FROM council_test_pair_approvals p
    JOIN council_test_enrollments e
      ON p.verified_credential_digest=e.credential_digest
    WHERE p.consumed_at>=p.approved_at AND p.consumed_at<p.pending_until
      AND length(p.verified_credential_digest)=64
      AND p.verified_credential_digest NOT GLOB '*[^0-9a-f]*'
      AND e.action_id='ACT-RECETTE-IPHONE-CONSEIL-P0-20261215'
      AND e.member_id='maitre-jedi'
)
INSERT INTO council_test_enrollments(credential_digest,action_id,member_id,expires_at,revoked)
SELECT digest,'ACT-RECETTE-IPHONE-ENVOI-P0-20261216','maitre-jedi',unixepoch()+900,0 FROM prior
WHERE (SELECT count(*) FROM prior)=1
  AND NOT EXISTS (SELECT 1 FROM council_test_enrollments
                  WHERE action_id='ACT-RECETTE-IPHONE-ENVOI-P0-20261216');
