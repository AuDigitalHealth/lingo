-- Issue #1949: the due date is derived from the requested date plus an SLA offset that depends on
-- the ticket's priority. The offsets live on priority_bucket rather than in code so an SLA change
-- is a data update, not a release.
--
-- Nullable on purpose: a bucket with no sla_days simply opts out of the calculation, so buckets
-- added later (via POST /api/tickets/priorityBuckets) do not have to carry an offset.
ALTER TABLE priority_bucket ADD COLUMN sla_days INTEGER;

-- priority_bucket is @Audited, so envers needs the column on the audit table too.
ALTER TABLE priority_bucket_aud ADD COLUMN sla_days INTEGER;

-- Seed the agreed offsets. Matched on name, which is the entity's @NaturalId and was settled by
-- V1_36 (1a/1b/2/3 -> 1/2/3/4). Priority 4 is 360 days, not 365, as specified.
UPDATE priority_bucket SET sla_days = 30  WHERE name = '1';
UPDATE priority_bucket SET sla_days = 60  WHERE name = '2';
UPDATE priority_bucket SET sla_days = 180 WHERE name = '3';
UPDATE priority_bucket SET sla_days = 360 WHERE name = '4';
