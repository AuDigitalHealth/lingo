-- Issue #1949, feedback from testing: priority 2 follows the release calendar too, and the release
-- rule takes a count.
--
-- V1_43 gave priority 1 the rule "the end of the release the request landed in". Priority 2 needs
-- "the end of the release after the one the request landed in" - a request made on 30 October,
-- inside the release running 19 October to 17 November, is due when the release running
-- 18 November to 17 December ships. Rather than a second rule for each distance, the rule is now
-- RELEASE_END and a priority says how many releases on from the request's release it is due:
-- 0 is that release, 1 the one after it, and so on.

ALTER TABLE priority_bucket ADD COLUMN releases_after INTEGER NOT NULL DEFAULT 0
  CONSTRAINT priority_bucket_releases_after_check CHECK (releases_after >= 0);

-- priority_bucket is @Audited, so envers needs the column on the audit table too. Nullable there,
-- matching V1_43: a delete revision records no values.
ALTER TABLE priority_bucket_aud ADD COLUMN releases_after INTEGER;

-- The old rule is the new one with a count of 0. This covers priority 1 and any priority someone
-- has since set to the release rule on the settings page.
UPDATE priority_bucket
   SET due_date_rule  = 'RELEASE_END',
       releases_after = 0
 WHERE due_date_rule = 'CURRENT_RELEASE_END';

-- Priority 2: one release after the request's release. Its offset is the fallback for a request
-- that lands outside every release window, or when the following release has not been set up yet:
-- the requested date plus 60 days, as V1_42 had it. V1_43 had made it the end of next month.
UPDATE priority_bucket
   SET due_date_rule   = 'RELEASE_END',
       releases_after  = 1,
       sla_offset      = 60,
       sla_offset_unit = 'DAYS',
       sla_rounding    = 'NONE'
 WHERE name = '2';
