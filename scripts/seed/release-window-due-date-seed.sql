-- Seed data for manually testing the release-window due date rule (#1949, branch
-- feature/1949-due-date-release-window).
--
-- The feature only fills a due date when a priority is *set*, so most tickets here are seeded with
-- a requested date but NO priority and NO due date. The manual test is to open each one, set the
-- priority named in its description, and check the due date that appears against the expected date
-- the description states.
--
-- Re-runnable. Everything it writes lives at id >= 9000, and the teardown at the top removes
-- exactly that range, so rows created through the app are never touched.
--
-- Run it with scripts/seed/seed-local-db.sh, or directly:
--   psql "postgresql://postgres@localhost:5431/snomio" -f scripts/seed/release-window-due-date-seed.sql
--
-- Ticket numbers are 'AMT-' plus the zero padded id, which is exactly what TicketNumberGenerator
-- produces for these ids. They are not cosmetic: GET /api/tickets/ticketNumber/{n} rejects with a
-- 400 any number that does not start with snomio.ticket.number.prefix, so a made up prefix makes
-- every seeded ticket unopenable by number. Change 'AMT' here if that property is changed, and the
-- padding if snomio.ticket.number.digits moves off 6.
--
-- No _aud rows are written. Nothing this feature reads goes near Envers, and a seeded ticket with
-- no revision history simply shows an empty history tab; the app writes revisions normally from
-- the first edit onwards.
--
-- Timestamps are written at +10 (Australia/Brisbane, the default snomio.timezone) around midday, so
-- the calendar day they render on does not depend on how the reader's zone is configured.

\set ON_ERROR_STOP on

BEGIN;

-- ---------------------------------------------------------------------------------------------
-- Teardown. Ordered so no foreign key is left dangling.
-- ---------------------------------------------------------------------------------------------
DELETE FROM ticket_external_requestors_aud WHERE ticket_id >= 9000;
DELETE FROM ticket_external_requestors     WHERE ticket_id >= 9000;
DELETE FROM ticket_labels_aud              WHERE ticket_id >= 9000;
DELETE FROM ticket_labels                  WHERE ticket_id >= 9000;
DELETE FROM ticket_aud                     WHERE id >= 9000;
DELETE FROM ticket                         WHERE id >= 9000;
DELETE FROM iteration                      WHERE id >= 9000;
DELETE FROM external_requestor             WHERE id >= 9000;
DELETE FROM priority_bucket_aud            WHERE id >= 9000;
DELETE FROM priority_bucket                WHERE id >= 9000;

-- ---------------------------------------------------------------------------------------------
-- Releases.
--
-- Deliberately NOT back to back. There is a two day gap between each pair, because a request that
-- lands in a gap is what exercises the fallback to the priority's own offset -- the case a
-- calendar of touching windows can never reach.
--
--   9001  20260327   05/01/2026 -> 27/03/2026
--                    (gap: 28-29 March)
--   9002  20260626   30/03/2026 -> 26/06/2026
--                    (gap: 27-28 June)
--   9003  20260925   29/06/2026 -> 25/09/2026
--                    (gap: 26-27 September)
--   9004  20261218   28/09/2026 -> 18/12/2026
--   9005  Hotfix     01/08/2026 -> 28/08/2026   overlaps 9003 and ends sooner
--   9006  Unscheduled 01/10/2026 -> NULL        half configured, must be skipped entirely
-- ---------------------------------------------------------------------------------------------
INSERT INTO iteration
    (id, version, name, start_date, end_date, active, completed, created, modified, created_by, modified_by)
VALUES
    (9001, 0, '20260327',    TIMESTAMPTZ '2026-01-05 12:00+10', TIMESTAMPTZ '2026-03-27 12:00+10', FALSE, TRUE,  NOW(), NOW(), 'seed', 'seed'),
    (9002, 0, '20260626',    TIMESTAMPTZ '2026-03-30 12:00+10', TIMESTAMPTZ '2026-06-26 12:00+10', FALSE, TRUE,  NOW(), NOW(), 'seed', 'seed'),
    (9003, 0, '20260925',    TIMESTAMPTZ '2026-06-29 12:00+10', TIMESTAMPTZ '2026-09-25 12:00+10', TRUE,  FALSE, NOW(), NOW(), 'seed', 'seed'),
    (9004, 0, '20261218',    TIMESTAMPTZ '2026-09-28 12:00+10', TIMESTAMPTZ '2026-12-18 12:00+10', FALSE, FALSE, NOW(), NOW(), 'seed', 'seed'),
    (9005, 0, 'Hotfix',      TIMESTAMPTZ '2026-08-01 12:00+10', TIMESTAMPTZ '2026-08-28 12:00+10', FALSE, FALSE, NOW(), NOW(), 'seed', 'seed'),
    (9006, 0, 'Unscheduled', TIMESTAMPTZ '2026-10-01 12:00+10', NULL,                              FALSE, FALSE, NOW(), NOW(), 'seed', 'seed');

-- ---------------------------------------------------------------------------------------------
-- Extra priorities.
--
-- V1_43 and V1_46 already seed the four production rules -- 1 follows the release calendar with an
-- end of next month fallback, 2 is the end of the release after, falling back to 60 days, 3 and 4
-- are 180 and 360 day offsets -- so those are left exactly as the migrations left them and are what
-- the tickets below exercise.
--
-- These two cover the edges no production priority reaches.
-- ---------------------------------------------------------------------------------------------
INSERT INTO priority_bucket
    (id, version, name, description, order_index, due_date_rule, sla_offset, sla_offset_unit, sla_rounding, created, modified, created_by, modified_by)
VALUES
    -- Follows the release calendar with no fallback at all: a request outside every window must
    -- come back with no due date rather than a date derived from a null.
    (9001, 0, 'Release only', 'Release end, and nothing if the request misses every window', 5,
     'RELEASE_END', NULL, 'DAYS', 'NONE', NOW(), NOW(), 'seed', 'seed'),
    -- Zero months rounded to the end of the month: "the end of the month the request arrived in".
    (9002, 0, 'End of month', 'Due at the end of the month the request arrived in', 6,
     'OFFSET', 0, 'MONTHS', 'END_OF_MONTH', NOW(), NOW(), 'seed', 'seed');

-- ---------------------------------------------------------------------------------------------
-- External requestors.
-- ---------------------------------------------------------------------------------------------
INSERT INTO external_requestor
    (id, version, name, description, display_color, created, modified, created_by, modified_by)
VALUES
    (9001, 0, 'TGA',     'Therapeutic Goods Administration', 'primary',   NOW(), NOW(), 'seed', 'seed'),
    (9002, 0, 'PBS',     'Pharmaceutical Benefits Scheme',   'secondary', NOW(), NOW(), 'seed', 'seed'),
    (9003, 0, 'Sponsor', 'Product sponsor',                  'success',   NOW(), NOW(), 'seed', 'seed');

-- ---------------------------------------------------------------------------------------------
-- Tickets.
--
-- State and ticket type ids are resolved from their labels rather than hardcoded, so the seed
-- survives a database whose ids differ from a freshly migrated one.
--
-- Every ticket except SEED-106 starts with no priority and no due date. Setting the priority named
-- in the description is the test.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket
    (id, version, ticket_number, title, description, assignee, iteration_id, priority_bucket_id,
     state_id, ticket_type_id, due_date, created, modified, created_by, modified_by)
SELECT v.id, 0, v.ticket_number, v.title, v.description, 'cgillespie', v.iteration_id,
       (SELECT id FROM priority_bucket WHERE name = v.priority_name),
       (SELECT id FROM state WHERE label = 'To Do'),
       (SELECT id FROM ticket_type WHERE name = 'Author Product'),
       v.due_date, v.created, v.created, 'seed', 'seed'
FROM (VALUES
    (9101::bigint, 'AMT-009101', 'Overlapping releases resolve to the soonest deadline',
     'Requested 10/08/2026, inside both 20260925 (ends 25/09) and Hotfix (ends 28/08). Set priority 1 -- expect 28/08/2026, the sooner of the two.',
     NULL::bigint, NULL::text, NULL::date, TIMESTAMPTZ '2026-08-12 12:00+10'),

    (9102::bigint, 'AMT-009102', 'Request inside one release window',
     'Requested 15/07/2026, inside 20260925 only. Set priority 1 -- expect 25/09/2026.',
     NULL::bigint, NULL::text, NULL::date, TIMESTAMPTZ '2026-07-16 12:00+10'),

    (9103::bigint, 'AMT-009103', 'Request on the last day of a release',
     'Requested 25/09/2026, the final day of 20260925. Set priority 1 -- expect 25/09/2026, not the next release.',
     NULL::bigint, NULL::text, NULL::date, TIMESTAMPTZ '2026-09-25 12:00+10'),

    (9104::bigint, 'AMT-009104', 'Request in the gap between two releases',
     'Requested 26/09/2026, after 20260925 ended and before 20261218 starts. Set priority 1 -- expect the fallback, 31/10/2026 (end of next month).',
     NULL::bigint, NULL::text, NULL::date, TIMESTAMPTZ '2026-09-26 12:00+10'),

    (9105::bigint, 'AMT-009105', 'Half configured release is skipped',
     'Requested 15/10/2026, inside 20261218 and also inside Unscheduled, which has no end date. Set priority 1 -- expect 18/12/2026; Unscheduled must be ignored, not read as a match.',
     NULL::bigint, NULL::text, NULL::date, TIMESTAMPTZ '2026-10-15 12:00+10'),

    (9106::bigint, 'AMT-009106', 'Hand set due date survives',
     'Requested 26/09/2026 with a due date already set to 25/12/2026. Set priority 1 -- the due date must NOT move.',
     NULL::bigint, NULL::text, DATE '2026-12-25', TIMESTAMPTZ '2026-09-26 12:00+10'),

    (9107::bigint, 'AMT-009107', 'No external requestor falls back to the created date',
     'No external requestor at all, created 15/07/2026. Set priority 1 -- the clock starts from the created date, so expect 25/09/2026 (inside 20260925).',
     NULL::bigint, NULL::text, NULL::date, TIMESTAMPTZ '2026-07-15 12:00+10'),

    (9108::bigint, 'AMT-009108', 'Earliest of several requestors drives the release lookup',
     'Two requestors: 10/08/2026 and 15/07/2026. The earlier one wins, and it sits inside 20260925 but outside Hotfix. Set priority 1 -- expect 25/09/2026, not 28/08/2026.',
     NULL::bigint, NULL::text, NULL::date, TIMESTAMPTZ '2026-08-12 12:00+10'),

    (9109::bigint, 'AMT-009109', 'Release rule with no fallback derives nothing',
     'Requested 26/09/2026, in the gap between releases. Set priority "Release only" -- expect the due date to stay blank.',
     NULL::bigint, NULL::text, NULL::date, TIMESTAMPTZ '2026-09-26 12:00+10'),

    (9110::bigint, 'AMT-009110', 'Priority 2 takes the release after',
     'Requested 15/07/2026, inside 20260925. Set priority 2 -- expect 18/12/2026, the end of 20261218. Hotfix starts later but ends sooner than 20260925, so it is not the next release.',
     NULL::bigint, NULL::text, NULL::date, TIMESTAMPTZ '2026-07-16 12:00+10'),

    (9111::bigint, 'AMT-009111', 'End of the requesting month',
     'Requested 15/07/2026. Set priority "End of month" -- expect 31/07/2026.',
     NULL::bigint, NULL::text, NULL::date, TIMESTAMPTZ '2026-07-16 12:00+10'),

    (9112::bigint, 'AMT-009112', 'Priority 2 early in the year',
     'Requested 31/01/2026, inside release 20260327. Set priority 2 -- expect 26/06/2026, the end of 20260626.',
     NULL::bigint, NULL::text, NULL::date, TIMESTAMPTZ '2026-02-01 12:00+10'),

    (9113::bigint, 'AMT-009113', 'Day offset still works unchanged',
     'Requested 15/07/2026. Set priority 3 -- expect 11/01/2027, the 180 day offset V1_42 seeded and V1_43 left alone.',
     NULL::bigint, NULL::text, NULL::date, TIMESTAMPTZ '2026-07-16 12:00+10'),

    -- Two already carrying a priority, so the backlog grid shows populated due dates on first load
    -- rather than a column of blanks.
    (9114::bigint, 'AMT-009114', 'Already prioritised, release derived',
     'Requested 15/07/2026 at priority 1, due date already derived as 25/09/2026.',
     9003::bigint, '1', DATE '2026-09-25', TIMESTAMPTZ '2026-07-16 12:00+10'),

    (9115::bigint, 'AMT-009115', 'Already prioritised, offset derived',
     'Requested 15/07/2026 at priority 2, due date set as 31/08/2026 under the old end of next month rule. Priority 2 now gives 18/12/2026.',
     9003::bigint, '2', DATE '2026-08-31', TIMESTAMPTZ '2026-07-16 12:00+10')
) AS v(id, ticket_number, title, description, iteration_id, priority_name, due_date, created);

-- ---------------------------------------------------------------------------------------------
-- Requested dates. SEED-107 deliberately has none, so its SLA clock starts from the created date.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket_external_requestors
    (id, version, ticket_id, external_requestor_id, date_requested, created, modified, created_by, modified_by)
VALUES
    (9101, 0, 9101, 9001, DATE '2026-08-10', TIMESTAMPTZ '2026-08-12 12:00+10', NULL, 'seed', 'seed'),
    (9102, 0, 9102, 9001, DATE '2026-07-15', TIMESTAMPTZ '2026-07-16 12:00+10', NULL, 'seed', 'seed'),
    (9103, 0, 9103, 9002, DATE '2026-09-25', TIMESTAMPTZ '2026-09-25 12:00+10', NULL, 'seed', 'seed'),
    (9104, 0, 9104, 9001, DATE '2026-09-26', TIMESTAMPTZ '2026-09-26 12:00+10', NULL, 'seed', 'seed'),
    (9105, 0, 9105, 9003, DATE '2026-10-15', TIMESTAMPTZ '2026-10-15 12:00+10', NULL, 'seed', 'seed'),
    (9106, 0, 9106, 9001, DATE '2026-09-26', TIMESTAMPTZ '2026-09-26 12:00+10', NULL, 'seed', 'seed'),
    -- 9107 has none on purpose.
    (9108, 0, 9108, 9001, DATE '2026-08-10', TIMESTAMPTZ '2026-08-12 12:00+10', NULL, 'seed', 'seed'),
    (9109, 0, 9108, 9002, DATE '2026-07-15', TIMESTAMPTZ '2026-08-12 12:00+10', NULL, 'seed', 'seed'),
    (9110, 0, 9109, 9001, DATE '2026-09-26', TIMESTAMPTZ '2026-09-26 12:00+10', NULL, 'seed', 'seed'),
    (9111, 0, 9110, 9002, DATE '2026-07-15', TIMESTAMPTZ '2026-07-16 12:00+10', NULL, 'seed', 'seed'),
    (9112, 0, 9111, 9001, DATE '2026-07-15', TIMESTAMPTZ '2026-07-16 12:00+10', NULL, 'seed', 'seed'),
    (9113, 0, 9112, 9003, DATE '2026-01-31', TIMESTAMPTZ '2026-02-01 12:00+10', NULL, 'seed', 'seed'),
    (9114, 0, 9113, 9001, DATE '2026-07-15', TIMESTAMPTZ '2026-07-16 12:00+10', NULL, 'seed', 'seed'),
    (9115, 0, 9114, 9001, DATE '2026-07-15', TIMESTAMPTZ '2026-07-16 12:00+10', NULL, 'seed', 'seed'),
    (9116, 0, 9115, 9001, DATE '2026-07-15', TIMESTAMPTZ '2026-07-16 12:00+10', NULL, 'seed', 'seed');

COMMIT;
