-- Seed data for manually testing the bulk import batch metadata (#1959, branch
-- feature/1959-bulk-import-artg-ids).
--
-- The change lets the Bulk Add External Requesters screen capture a request date, a priority, a due
-- date and a single comment for the whole batch, and stamp all four across the tickets the batch
-- touches. The interesting rules are on the tickets that ALREADY exist for an imported ARTG ID:
--
--   * the priority only ever fills a blank one, so triage already done is never clobbered
--   * an explicit due date from the screen always wins
--   * a blank due date falls through to the #1949 calculation, which fills a blank one only
--   * the comment lands on every ticket in the batch
--   * a newly linked external requestor carries the batch's request date
--   * a ticket labelled Duplicate is skipped entirely
--
-- So this seed gives you six tickets that already carry an ARTG ID, each set up to prove one of
-- those. Every ticket's description states the ARTG ID and the answer to expect.
--
-- It takes two imports, because a blank due date and an explicit one are different code paths and
-- the screen pre-fills the field:
--
--   Batch A -- ARTG IDs 400001, 400002, 400003, 400004, 400006
--              Requester TGA, request date 15/07/2026, priority 1, due date CLEARED, any comment.
--              Clearing the due date is the point: leave the pre-filled date in and the batch
--              carries an explicit one, and AMT-009103 no longer tests what it is there to test.
--
--   Batch B -- ARTG ID 400005 on its own
--              Request date 15/07/2026, priority 1, due date typed over to 31/03/2027.
--
-- While filling batch A in, the due date field is worth watching before you clear it: with the
-- request date on 15/07/2026 it should read 25/09/2026 for priority 1 (the release calendar),
-- 18/12/2026 for priority 2 (the end of the release after, 20261218) and 11/01/2027 for priority 3
-- (180 days).
-- That preview is the screen mirroring the backend's rule rather than assuming a day offset.
--
-- New ARTG IDs -- ones with no ticket yet -- are deliberately NOT part of this seed. Creating a
-- ticket from an ARTG ID calls Sergio at sergio.base.url (http://localhost:8085), which the local
-- and dc4h profiles both switch off, so an unknown ARTG ID comes back in "skipped" rather than
-- creating anything. Testing the created-ticket path needs Sergio running; the container tests in
-- TicketControllerContainerTest cover it against a stub.
--
-- Re-runnable. Everything it writes lives at id >= 9000, and the teardown at the top removes
-- exactly that range, so rows created through the app are never touched. Note that the seeds in
-- this directory share that range: loading this one clears release-window-due-date-seed.sql, and
-- vice versa. Load the seed for the branch you are testing.
--
-- Run it with scripts/seed/seed-local-db.sh, or directly:
--   psql "postgresql://postgres@localhost:5431/snomio" -f scripts/seed/bulk-import-batch-metadata-seed.sql
--
-- Ticket numbers are 'AMT-' plus the zero padded id, which is exactly what TicketNumberGenerator
-- produces for these ids. They are not cosmetic: GET /api/tickets/ticketNumber/{n} rejects with a
-- 400 any number that does not start with snomio.ticket.number.prefix, so a made up prefix makes
-- every seeded ticket unopenable by number. Change 'AMT' here if that property is changed, and the
-- padding if snomio.ticket.number.digits moves off 6.
--
-- Timestamps are written at +10 (Australia/Brisbane, the default snomio.timezone) around midday, so
-- the calendar day they render on does not depend on how the reader's zone is configured.

\set ON_ERROR_STOP on

BEGIN;

-- ---------------------------------------------------------------------------------------------
-- Teardown. Ordered so no foreign key is left dangling.
-- ---------------------------------------------------------------------------------------------
DELETE FROM comment                            WHERE ticket_id >= 9000;
DELETE FROM ticket_external_requestors_aud     WHERE ticket_id >= 9000;
DELETE FROM ticket_external_requestors         WHERE ticket_id >= 9000;
DELETE FROM ticket_labels_aud                  WHERE ticket_id >= 9000;
DELETE FROM ticket_labels                      WHERE ticket_id >= 9000;
DELETE FROM ticket_additional_field_values_aud WHERE ticket_id >= 9000;
DELETE FROM ticket_additional_field_values     WHERE ticket_id >= 9000;
DELETE FROM additional_field_value             WHERE id >= 9000;
DELETE FROM ticket_aud                         WHERE id >= 9000;
DELETE FROM ticket                             WHERE id >= 9000;
DELETE FROM iteration                          WHERE id >= 9000;
DELETE FROM external_requestor                 WHERE id >= 9000;
DELETE FROM priority_bucket_aud                WHERE id >= 9000;
DELETE FROM priority_bucket                    WHERE id >= 9000;

-- ---------------------------------------------------------------------------------------------
-- Priority rules, reset to exactly what V1_43 and V1_46 seed.
--
-- Priorities 1 to 4 are migration rows, not seed rows, so they sit below the id >= 9000 range and
-- survive the teardown -- including any edit made through the Edit Priorities settings page, and
-- including whatever a different branch's seed last set them to. The expected dates below are
-- arithmetic on these four values, so the seed restates them rather than trusting what it finds.
-- ---------------------------------------------------------------------------------------------
UPDATE priority_bucket
   SET due_date_rule = 'RELEASE_END', releases_after = 0, sla_offset = 1, sla_offset_unit = 'MONTHS', sla_rounding = 'END_OF_MONTH'
 WHERE name = '1';
UPDATE priority_bucket
   SET due_date_rule = 'RELEASE_END', releases_after = 1, sla_offset = 60, sla_offset_unit = 'DAYS', sla_rounding = 'NONE'
 WHERE name = '2';
UPDATE priority_bucket
   SET due_date_rule = 'OFFSET', releases_after = 0, sla_offset = 180, sla_offset_unit = 'DAYS', sla_rounding = 'NONE'
 WHERE name = '3';
UPDATE priority_bucket
   SET due_date_rule = 'OFFSET', releases_after = 0, sla_offset = 360, sla_offset_unit = 'DAYS', sla_rounding = 'NONE'
 WHERE name = '4';

-- ---------------------------------------------------------------------------------------------
-- Releases.
--
-- Priority 1 is due at the end of the release the request landed in, so the screen's due date
-- preview and the backend both need a calendar to read. The batch request date this seed is built
-- around, 15/07/2026, sits inside 20260925 and inside no other window.
--
--   9001  20260327   05/01/2026 -> 27/03/2026    <- covers 10/03/2026, the earlier date on AMT-009104
--   9002  20260626   30/03/2026 -> 26/06/2026
--   9003  20260925   29/06/2026 -> 25/09/2026    <- covers 15/07/2026, the batch request date
--   9004  20261218   28/09/2026 -> 18/12/2026
--
-- Two releases matter here rather than one, so the earliest-requestor rule is visible: AMT-009104
-- lands in a different release from every other ticket in the batch, and therefore gets a
-- different due date from the same import.
-- ---------------------------------------------------------------------------------------------
INSERT INTO iteration
    (id, version, name, start_date, end_date, active, completed, created, modified, created_by, modified_by)
VALUES
    (9001, 0, '20260327', TIMESTAMPTZ '2026-01-05 12:00+10', TIMESTAMPTZ '2026-03-27 12:00+10', FALSE, TRUE,  NOW(), NOW(), 'seed', 'seed'),
    (9002, 0, '20260626', TIMESTAMPTZ '2026-03-30 12:00+10', TIMESTAMPTZ '2026-06-26 12:00+10', FALSE, TRUE,  NOW(), NOW(), 'seed', 'seed'),
    (9003, 0, '20260925', TIMESTAMPTZ '2026-06-29 12:00+10', TIMESTAMPTZ '2026-09-25 12:00+10', TRUE,  FALSE, NOW(), NOW(), 'seed', 'seed'),
    (9004, 0, '20261218', TIMESTAMPTZ '2026-09-28 12:00+10', TIMESTAMPTZ '2026-12-18 12:00+10', FALSE, FALSE, NOW(), NOW(), 'seed', 'seed');

-- ---------------------------------------------------------------------------------------------
-- External requestors. TGA is the one the batch adds; PBS is already on AMT-009104, to show that
-- an existing link is left exactly as it was.
-- ---------------------------------------------------------------------------------------------
INSERT INTO external_requestor
    (id, version, name, description, display_color, created, modified, created_by, modified_by)
VALUES
    (9001, 0, 'TGA', 'Therapeutic Goods Administration', 'primary',   NOW(), NOW(), 'seed', 'seed'),
    (9002, 0, 'PBS', 'Pharmaceutical Benefits Scheme',   'secondary', NOW(), NOW(), 'seed', 'seed');

-- ---------------------------------------------------------------------------------------------
-- Tickets.
--
-- State and ticket type ids are resolved from their labels rather than hardcoded, so the seed
-- survives a database whose ids differ from a freshly migrated one.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket
    (id, version, ticket_number, title, description, assignee, iteration_id, priority_bucket_id,
     state_id, ticket_type_id, due_date, created, modified, created_by, modified_by)
SELECT v.id, 0, v.ticket_number, v.title, v.description, 'cgillespie', NULL,
       (SELECT id FROM priority_bucket WHERE name = v.priority_name),
       (SELECT id FROM state WHERE label = 'To Do'),
       (SELECT id FROM ticket_type WHERE name = 'Author Product'),
       v.due_date, v.created, v.created, 'seed', 'seed'
FROM (VALUES
    (9101::bigint, 'AMT-009101', 'Batch A: a blank priority is filled by the batch',
     'ARTG ID 400001. Starts with no priority, no due date and no external requestor. After batch A expect priority 1, TGA attached with a request date of 15/07/2026, a due date of 25/09/2026 (the end of release 20260925, which 15/07/2026 falls inside), and the batch comment.',
     NULL::text, NULL::date, TIMESTAMPTZ '2026-07-01 12:00+10'),

    (9102::bigint, 'AMT-009102', 'Batch A: triage already done is not clobbered',
     'ARTG ID 400002. Starts with priority 3, set by triage, and no due date. After batch A the priority must STILL be 3, not 1 -- and because the due date derives from the priority the ticket actually has, expect 11/01/2027 (15/07/2026 + 180 days), not the 25/09/2026 that priority 1 would have given.',
     '3', NULL::date, TIMESTAMPTZ '2026-07-01 12:00+10'),

    (9103::bigint, 'AMT-009103', 'Batch A: a hand set due date survives a blank one',
     'ARTG ID 400003. Starts with no priority and a due date already set by hand to 25/12/2026. After batch A the priority fills in as 1, but the due date must NOT move off 25/12/2026 -- the calculation only ever fills a blank. This is the case that needs the due date field on the screen CLEARED before submitting; an explicit one would overwrite it, which is what AMT-009105 covers.',
     NULL::text, DATE '2026-12-25', TIMESTAMPTZ '2026-07-01 12:00+10'),

    (9104::bigint, 'AMT-009104', 'Batch A: the earliest requestor date starts the clock',
     'ARTG ID 400004. Starts with no priority, no due date, and PBS already attached with a request date of 10/03/2026. After batch A expect priority 1, PBS still on 10/03/2026 and not duplicated, and TGA added at 15/07/2026. The due date is 27/03/2026 -- the end of release 20260327 -- because 10/03/2026 is the earlier of the two requestor dates and it is that one the clock starts from. Every other ticket in batch A gets 25/09/2026; this is the one that differs, and that difference is the rule.',
     NULL::text, NULL::date, TIMESTAMPTZ '2026-07-01 12:00+10'),

    (9105::bigint, 'AMT-009105', 'Batch B: an explicit due date wins over the calculation',
     'ARTG ID 400005. Starts with no priority and no due date. Import this one ALONE as batch B, with priority 1, request date 15/07/2026 and the due date typed over to 31/03/2027. Expect 31/03/2027, not the 25/09/2026 the rule would have derived.',
     NULL::text, NULL::date, TIMESTAMPTZ '2026-07-01 12:00+10'),

    (9106::bigint, 'AMT-009106', 'Batch A: a duplicate ticket is skipped entirely',
     'ARTG ID 400006. Labelled Duplicate. Include it in batch A along with everything else -- it must come back COMPLETELY unchanged: still no priority, still no due date, no TGA attached, and no batch comment.',
     NULL::text, NULL::date, TIMESTAMPTZ '2026-07-01 12:00+10')
) AS v(id, ticket_number, title, description, priority_name, due_date, created);

-- ---------------------------------------------------------------------------------------------
-- ARTG IDs. These are the values to paste into the bulk import screen.
-- ---------------------------------------------------------------------------------------------
INSERT INTO additional_field_value
    (id, version, additional_field_type_id, value_of, created, modified, created_by, modified_by)
SELECT v.id, 0, (SELECT id FROM additional_field_type WHERE name = 'ARTGID'), v.value_of,
       NOW(), NOW(), 'seed', 'seed'
FROM (VALUES
    (9001::bigint, '400001'),
    (9002::bigint, '400002'),
    (9003::bigint, '400003'),
    (9004::bigint, '400004'),
    (9005::bigint, '400005'),
    (9006::bigint, '400006')
) AS v(id, value_of);

INSERT INTO ticket_additional_field_values (ticket_id, additional_field_value_id)
VALUES
    (9101, 9001),
    (9102, 9002),
    (9103, 9003),
    (9104, 9004),
    (9105, 9005),
    (9106, 9006);

-- ---------------------------------------------------------------------------------------------
-- The one pre-existing requestor link, on AMT-009104. Its date is earlier than the batch's, which
-- is what makes it the one the SLA clock starts from.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket_external_requestors
    (id, version, ticket_id, external_requestor_id, date_requested, created, modified, created_by, modified_by)
VALUES
    (9001, 0, 9104, 9002, DATE '2026-03-10', NOW(), NOW(), 'seed', 'seed');

-- ---------------------------------------------------------------------------------------------
-- The Duplicate label on AMT-009106, which is what makes the bulk import skip it.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket_labels (ticket_id, label_id)
SELECT 9106, id FROM label WHERE name = 'Duplicate';

COMMIT;
