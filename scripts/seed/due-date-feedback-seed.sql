-- Seed data for manually testing the feedback on #1949 (branch fix/1949-due-date-feedback):
--
--   1. Priority 2 is due at the end of the release after the one the request landed in, falling
--      back to the requested date + 60 days. The release rule now takes a count ("releases after
--      the request's release"), so the seed also adds a priority set to 2.
--   2. Changing the priority of a ticket that already has a due date offers to replace it.
--   3. Dates on the ticket screen show as DD/MM/YYYY whatever the browser's locale.
--
-- The releases are the two the tester set up. Most tickets start with no priority and no due date;
-- the manual test is to open each one, do what its description says, and compare the result with
-- the expected date it states.
--
-- Priority 2's new rule comes from migration V1_46, not from this seed, so start the app on this
-- branch (Flyway applies it) before testing. The seed does not touch the four standard priorities;
-- it adds one of its own, "Two releases on", at id 9701.
--
-- Re-runnable. Everything it writes lives at ids 9700-9799, and the teardown at the top removes
-- exactly that band, so rows created through the app and the other seeds' bands are never touched.
--
-- Other seeds add releases of their own (base-dev-seed has 20261218 and 20270319). They do not
-- change the tester's two cases, because November and December 2026 end soonest. The two fallback
-- cases are in 2028, clear of every other seed's releases.
--
-- Run it with scripts/seed/seed-local-db.sh due-date-feedback-seed.sql
--
-- Ticket numbers are 'AMT-' plus the zero padded id, which is what TicketNumberGenerator produces
-- for these ids; see release-window-due-date-seed.sql for why that matters. Timestamps are written
-- at +10 (Australia/Brisbane, the default snomio.timezone) around midday.

\set ON_ERROR_STOP on

BEGIN;

-- ---------------------------------------------------------------------------------------------
-- Teardown. Ordered so no foreign key is left dangling.
-- ---------------------------------------------------------------------------------------------
DELETE FROM ticket_external_requestors_aud WHERE ticket_id BETWEEN 9700 AND 9799;
DELETE FROM ticket_external_requestors     WHERE ticket_id BETWEEN 9700 AND 9799;
DELETE FROM ticket_labels_aud              WHERE ticket_id BETWEEN 9700 AND 9799;
DELETE FROM ticket_labels                  WHERE ticket_id BETWEEN 9700 AND 9799;
DELETE FROM ticket_aud                     WHERE id BETWEEN 9700 AND 9799;
DELETE FROM ticket                         WHERE id BETWEEN 9700 AND 9799;
DELETE FROM iteration                      WHERE id BETWEEN 9700 AND 9799;
DELETE FROM external_requestor             WHERE id BETWEEN 9700 AND 9799;
DELETE FROM priority_bucket_aud            WHERE id BETWEEN 9700 AND 9799;
DELETE FROM priority_bucket                WHERE id BETWEEN 9700 AND 9799;

-- ---------------------------------------------------------------------------------------------
-- Releases. The first two are the ones the tester created.
--
--   9701  November 2026   19/10/2026 -> 17/11/2026
--   9702  December 2026   18/11/2026 -> 17/12/2026
--   9703  March 2028      01/03/2028 -> 31/03/2028   the last release set up
--   9704  January 2027    18/12/2026 -> 17/01/2027   two releases on from November 2026
-- ---------------------------------------------------------------------------------------------
INSERT INTO iteration
    (id, version, name, start_date, end_date, active, completed, created, modified, created_by, modified_by)
VALUES
    (9701, 0, 'November 2026', TIMESTAMPTZ '2026-10-19 12:00+10', TIMESTAMPTZ '2026-11-17 12:00+10', FALSE, FALSE, NOW(), NOW(), 'seed', 'seed'),
    (9702, 0, 'December 2026', TIMESTAMPTZ '2026-11-18 12:00+10', TIMESTAMPTZ '2026-12-17 12:00+10', FALSE, FALSE, NOW(), NOW(), 'seed', 'seed'),
    (9703, 0, 'March 2028',    TIMESTAMPTZ '2028-03-01 12:00+10', TIMESTAMPTZ '2028-03-31 12:00+10', FALSE, FALSE, NOW(), NOW(), 'seed', 'seed'),
    (9704, 0, 'January 2027',  TIMESTAMPTZ '2026-12-18 12:00+10', TIMESTAMPTZ '2027-01-17 12:00+10', FALSE, FALSE, NOW(), NOW(), 'seed', 'seed');

-- A priority that counts two releases on, falling back to 60 days like priority 2.
INSERT INTO priority_bucket
    (id, version, name, description, order_index, due_date_rule, releases_after, sla_offset, sla_offset_unit, sla_rounding, created, modified, created_by, modified_by)
VALUES
    (9701, 0, 'Two releases on', 'Due at the end of the second release after the request''s release', 7,
     'RELEASE_END', 2, 60, 'DAYS', 'NONE', NOW(), NOW(), 'seed', 'seed');

INSERT INTO external_requestor
    (id, version, name, description, display_color, created, modified, created_by, modified_by)
VALUES
    (9701, 0, 'Due date tester', 'Requester for the #1949 feedback seed', 'primary', NOW(), NOW(), 'seed', 'seed');

-- ---------------------------------------------------------------------------------------------
-- Tickets. State and ticket type ids are resolved from their labels.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket
    (id, version, ticket_number, title, description, assignee, priority_bucket_id,
     state_id, ticket_type_id, due_date, created, modified, created_by, modified_by)
SELECT v.id, 0, v.ticket_number, v.title, v.description, 'cgillespie',
       (SELECT id FROM priority_bucket WHERE name = v.priority_name),
       (SELECT id FROM state WHERE label = 'To Do'),
       (SELECT id FROM ticket_type WHERE name = 'Author Product'),
       v.due_date, v.created, v.created, 'seed', 'seed'
FROM (VALUES
    -- 1. Priority 2 follows the release calendar.
    (9701::bigint, 'AMT-009701', 'Priority 2, requested 30/10/2026',
     'Requested 30/10/2026, inside November 2026. Set priority 2 -- expect 17/12/2026, the end of December 2026. (Before this fix: 30/11/2026.)',
     NULL::text, NULL::date, TIMESTAMPTZ '2026-10-30 12:00+10'),

    (9702::bigint, 'AMT-009702', 'Priority 2, requested 01/11/2026',
     'Requested 01/11/2026, inside November 2026. Set priority 2 -- expect 17/12/2026. (Before this fix: 31/12/2026.)',
     NULL::text, NULL::date, TIMESTAMPTZ '2026-11-01 12:00+10'),

    (9703::bigint, 'AMT-009703', 'Priority 2, request in the last release set up',
     'Requested 15/03/2028, inside March 2028, and no release is set up after it. Set priority 2 -- expect the fallback, 14/05/2028 (60 days later).',
     NULL::text, NULL::date, TIMESTAMPTZ '2028-03-15 12:00+10'),

    (9704::bigint, 'AMT-009704', 'Priority 2, request outside every release',
     'Requested 01/06/2028, after every release. Set priority 2 -- expect the fallback, 31/07/2028 (60 days later).',
     NULL::text, NULL::date, TIMESTAMPTZ '2028-06-01 12:00+10'),

    (9709::bigint, 'AMT-009709', 'Two releases on, requested 30/10/2026',
     'Requested 30/10/2026, inside November 2026. Set the priority "Two releases on" -- expect 17/01/2027, the end of January 2027 (November -> December -> January). On Edit Priorities, this priority shows "Release end + 2, else 60 days".',
     NULL::text, NULL::date, TIMESTAMPTZ '2026-10-30 12:00+10'),

    -- 2. The recalculation prompt.
    (9705::bigint, 'AMT-009705', 'Wrong priority picked: change it',
     'Requested 30/10/2026, already at priority 2 with its due date 17/12/2026. Change the priority to 1 -- you should be asked to change the due date to 17/11/2026 or keep 17/12/2026. Choose Change: the due date becomes 17/11/2026.',
     '2', DATE '2026-12-17', TIMESTAMPTZ '2026-10-30 12:00+10'),

    (9706::bigint, 'AMT-009706', 'Hand set due date: keep it',
     'Requested 30/10/2026, no priority, due date set by hand to 25/12/2026. Set priority 1 -- you should be asked to change it to 17/11/2026 or keep 25/12/2026. Choose Keep: the due date stays 25/12/2026.',
     NULL::text, DATE '2026-12-25', TIMESTAMPTZ '2026-10-30 12:00+10'),

    (9707::bigint, 'AMT-009707', 'Due date already matches: no question',
     'Requested 30/10/2026, no priority, due date already 17/11/2026. Set priority 1 -- it gives the same date, so you should NOT be asked anything.',
     NULL::text, DATE '2026-11-17', TIMESTAMPTZ '2026-10-30 12:00+10'),

    -- 3. Date format. A day of 12 or less is the only kind a month-first format can misread.
    (9708::bigint, 'AMT-009708', 'Due date shows day first',
     'Due date 05/12/2026 (5 December). Open the ticket in a browser set to US English -- the due date, in both the view and the date picker, must read 05/12/2026, not 12/05/2026.',
     NULL::text, DATE '2026-12-05', TIMESTAMPTZ '2026-11-03 12:00+10')
) AS v(id, ticket_number, title, description, priority_name, due_date, created);

-- 9708 has no external requestor; nothing on it is derived.
INSERT INTO ticket_external_requestors
    (id, version, ticket_id, external_requestor_id, date_requested, created, modified, created_by, modified_by)
VALUES
    (9701, 0, 9701, 9701, DATE '2026-10-30', TIMESTAMPTZ '2026-10-30 12:00+10', NULL, 'seed', 'seed'),
    (9702, 0, 9702, 9701, DATE '2026-11-01', TIMESTAMPTZ '2026-11-01 12:00+10', NULL, 'seed', 'seed'),
    (9703, 0, 9703, 9701, DATE '2028-03-15', TIMESTAMPTZ '2028-03-15 12:00+10', NULL, 'seed', 'seed'),
    (9704, 0, 9704, 9701, DATE '2028-06-01', TIMESTAMPTZ '2028-06-01 12:00+10', NULL, 'seed', 'seed'),
    (9705, 0, 9705, 9701, DATE '2026-10-30', TIMESTAMPTZ '2026-10-30 12:00+10', NULL, 'seed', 'seed'),
    (9706, 0, 9706, 9701, DATE '2026-10-30', TIMESTAMPTZ '2026-10-30 12:00+10', NULL, 'seed', 'seed'),
    (9707, 0, 9707, 9701, DATE '2026-10-30', TIMESTAMPTZ '2026-10-30 12:00+10', NULL, 'seed', 'seed'),
    (9709, 0, 9709, 9701, DATE '2026-10-30', TIMESTAMPTZ '2026-10-30 12:00+10', NULL, 'seed', 'seed');

COMMIT;
