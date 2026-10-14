-- Issue #1949: a due date that follows the release calendar.
--
-- V1_42 gave every priority a plain day offset. That cannot express either of the two rules the
-- backlog actually runs on: "due at the end of the release the request landed in", and "due at the
-- end of next month". The first needs the release calendar; the second needs whole calendar months,
-- because a one-month SLA on a request that arrived on 16 July is due 31 July, and thirty days
-- makes it 15 August.
--
-- So a priority now carries a rule, and an offset expressed as a number, a unit and a rounding
-- step. Every column defaults to the behaviour V1_42 seeded, so a priority nobody re-configures
-- keeps producing the dates it always did.

-- A column named sla_days holding 1 to mean one month is a lie in the schema, so rename rather
-- than leave the old name beside a unit column. Nothing outside this repo reads the field, and
-- V1_42 is not yet on main.
ALTER TABLE priority_bucket RENAME COLUMN sla_days TO sla_offset;

ALTER TABLE priority_bucket
  ADD COLUMN due_date_rule   VARCHAR(32) NOT NULL DEFAULT 'OFFSET',
  ADD COLUMN sla_offset_unit VARCHAR(16) NOT NULL DEFAULT 'DAYS',
  ADD COLUMN sla_rounding    VARCHAR(16) NOT NULL DEFAULT 'NONE';

-- priority_bucket is @Audited, so envers needs the columns on the audit table too. Nullable there,
-- matching V1_42 and every other audited column: a delete revision records no values.
ALTER TABLE priority_bucket_aud RENAME COLUMN sla_days TO sla_offset;

ALTER TABLE priority_bucket_aud
  ADD COLUMN due_date_rule   VARCHAR(32),
  ADD COLUMN sla_offset_unit VARCHAR(16),
  ADD COLUMN sla_rounding    VARCHAR(16);

-- Re-seed the agreed rules. Matched on name, which is the entity's @NaturalId and was settled by
-- V1_36 (1a/1b/2/3 -> 1/2/3/4).
--
-- Priority 1 tracks the release: a request that lands inside a release window is due when that
-- release ships. Its offset is the fallback for a request that lands outside every window, and for
-- a site that has not filled in its release dates -- one month, end of month, i.e. the end of next
-- month.
UPDATE priority_bucket
   SET due_date_rule   = 'CURRENT_RELEASE_END',
       sla_offset      = 1,
       sla_offset_unit = 'MONTHS',
       sla_rounding    = 'END_OF_MONTH'
 WHERE name = '1';

-- Priority 2 is the end of next month outright, with no reference to the release calendar.
UPDATE priority_bucket
   SET due_date_rule   = 'OFFSET',
       sla_offset      = 1,
       sla_offset_unit = 'MONTHS',
       sla_rounding    = 'END_OF_MONTH'
 WHERE name = '2';

-- Priorities 3 and 4 keep the day offsets V1_42 gave them. The rules above were specified for 1
-- and 2 only, and the settings page can change these without a migration if that changes.
