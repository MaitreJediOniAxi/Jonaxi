CREATE TABLE IF NOT EXISTS council_github_read_pilot (
 id TEXT PRIMARY KEY CHECK(id='read-public-issue-33'),
 phase TEXT NOT NULL CHECK(phase IN ('received','complete','failed')),
 received_at INTEGER NOT NULL,
 result TEXT,
 CHECK((phase='complete' AND result IS NOT NULL) OR (phase!='complete' AND result IS NULL))
);

-- Separate operator activation, never run in production:
-- 1) Provision the exact action enrollment for the previously verified owner device,
--    with a short expiry; do not renew or reuse an earlier action enrollment.
-- 2) Enable P0_COUNCIL_GITHUB_READ on the isolated TEST Worker only.
-- 3) After the owner's Face ID test, revoke this action enrollment and disable the flag.
