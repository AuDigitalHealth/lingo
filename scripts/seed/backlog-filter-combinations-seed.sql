-- Seed data for backlog filter combinations (issue #2062): "Has / Has none of" on labels and
-- external requesters, OR groups, and the quick search narrowing the column filters.
--
-- Six tickets, every title starting "Filter combo:". Type that into the quick search first, so
-- each check below runs over these six tickets only. Each ticket's description lists the checks
-- that should find it.
--
--   Ticket      Labels      External requesters  Release    Status
--   AMT-009601  AMT         TGA                  20261218   To Do
--   AMT-009602  AMT, MC     TGA, Hospital        20261218   To Do
--   AMT-009603  MC          Hospital             20261218   To Do
--   AMT-009604  (none)      (none)               20261218   To Do
--   AMT-009605  AMT         (none)               (none)     Closed
--   AMT-009606  (none)      (none)               (none)     To Do, assigned to cgillespie
--
-- With the quick search "Filter combo":
--   1. Labels: Has AMT, Has none of MC                       -> 9601, 9605
--   2. Labels: Has (Any) Unassigned, AMT                     -> 9601, 9602, 9604, 9605, 9606
--   3. Labels: Has none of Unassigned, AMT                   -> 9603
--   3a. Labels: Has (All) Unassigned, AMT                    -> none; no ticket can be both
--      (before the fix: the same five as check 2)
--   4. External Requesters: Has (Any) Unassigned, TGA        -> 9601, 9602, 9604, 9605, 9606
--   5. Release = 20261218, then + OR group, Assignee = cgillespie
--                                                            -> 9601, 9602, 9603, 9604, 9606
--      (9606 has no release; before the fix the OR dropped it)
--   6. Ticket contains AMT-0096 and Title contains MC        -> 9602, 9603 (was all six)
--   7. Title contains "no release"                           -> 9605, 9606 (was all six)
--
-- Two filters saved in the old format, to load with Load Filter:
--   "Seed 2062: old quick search and title" - the quick search box fills with "Filter combo"
--     and the Title column filter with "no release": 9605, 9606.
--   "Seed 2062: old missing at least one" - the Labels filter shows the "can't be edited"
--     notice for AMT, MC: 9601, 9603, 9604, 9605, 9606 (not 9602, which has both).
--
-- Re-runnable. Everything it writes lives at ids 9600-9699, and the teardown at the top
-- removes exactly that range, so rows created through the app are never touched.
--
-- Run it with scripts/seed/seed-local-db.sh backlog-filter-combinations-seed.sql
--
-- Timestamps are written at +10 (Australia/Brisbane, the default snomio.timezone) around
-- midday, so the calendar day they render on does not depend on the reader's zone.

\set ON_ERROR_STOP on

BEGIN;

-- ---------------------------------------------------------------------------------------------
-- Teardown. Ordered so no foreign key is left dangling.
-- ---------------------------------------------------------------------------------------------
DELETE FROM ticket_filters                 WHERE id BETWEEN 9600 AND 9699;
DELETE FROM ticket_external_requestors_aud WHERE ticket_id BETWEEN 9600 AND 9699;
DELETE FROM ticket_external_requestors     WHERE ticket_id BETWEEN 9600 AND 9699;
DELETE FROM ticket_labels_aud              WHERE ticket_id BETWEEN 9600 AND 9699 OR label_id BETWEEN 9600 AND 9699;
DELETE FROM ticket_labels                  WHERE ticket_id BETWEEN 9600 AND 9699 OR label_id BETWEEN 9600 AND 9699;
DELETE FROM ticket_aud                     WHERE id BETWEEN 9600 AND 9699;
DELETE FROM ticket                         WHERE id BETWEEN 9600 AND 9699;
DELETE FROM label                          WHERE id BETWEEN 9600 AND 9699;

-- ---------------------------------------------------------------------------------------------
-- Reference data. The two labels from the issue; the release and requesters already exist in
-- a database the base seed has been loaded into, and are added if not.
-- ---------------------------------------------------------------------------------------------
INSERT INTO label
    (id, version, name, description, display_color, created, modified, created_by, modified_by)
VALUES
    (9601, 0, 'AMT', 'Australian Medicines Terminology', '#00A2AE', NOW(), NOW(), 'seed', 'seed'),
    (9602, 0, 'MC',  'Medicinal component',              '#FFBF00', NOW(), NOW(), 'seed', 'seed')
ON CONFLICT (name) DO NOTHING;

INSERT INTO iteration
    (id, version, name, start_date, end_date, active, completed, created, modified, created_by, modified_by)
VALUES
    (9601, 0, '20261218', TIMESTAMPTZ '2026-09-28 12:00+10', TIMESTAMPTZ '2026-12-18 12:00+10', TRUE, FALSE, NOW(), NOW(), 'seed', 'seed')
ON CONFLICT (name) DO NOTHING;

INSERT INTO external_requestor
    (id, version, name, description, display_color, created, modified, created_by, modified_by)
VALUES
    (9601, 0, 'TGA',      'Therapeutic Goods Administration', '#00A2AE', NOW(), NOW(), 'seed', 'seed'),
    (9602, 0, 'Hospital', 'Hospital pharmacy',                '#ce93d8', NOW(), NOW(), 'seed', 'seed')
ON CONFLICT (name) DO NOTHING;

-- ---------------------------------------------------------------------------------------------
-- Tickets. State, type and release are resolved by name rather than hardcoded.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket
    (id, version, ticket_number, title, description, assignee,
     state_id, ticket_type_id, iteration_id, created, modified, created_by, modified_by)
SELECT v.id, 0, v.ticket_number, v.title, v.description, v.assignee,
       (SELECT id FROM state WHERE label = v.state_label),
       (SELECT id FROM ticket_type ORDER BY id LIMIT 1),
       (SELECT id FROM iteration WHERE name = v.release),
       v.created, v.created, 'seed', 'seed'
FROM (VALUES
    (9601::bigint, 'AMT-009601', 'Filter combo: AMT only',
     'Labels AMT; requester TGA; release 20261218. Found by checks 1, 2, 4 and 5.',
     NULL, 'To Do', '20261218', TIMESTAMPTZ '2026-10-01 12:00+10'),

    (9602::bigint, 'AMT-009602', 'Filter combo: AMT and MC',
     'Labels AMT and MC; requesters TGA and Hospital; release 20261218. Found by checks 2, 4, 5 and 6. Not by check 1 - it has MC.',
     NULL, 'To Do', '20261218', TIMESTAMPTZ '2026-10-02 12:00+10'),

    (9603::bigint, 'AMT-009603', 'Filter combo: MC only',
     'Label MC; requester Hospital; release 20261218. Found by checks 3, 5 and 6.',
     NULL, 'To Do', '20261218', TIMESTAMPTZ '2026-10-05 12:00+10'),

    (9604::bigint, 'AMT-009604', 'Filter combo: no labels',
     'No labels or requesters; release 20261218. Found by checks 2, 4 and 5.',
     NULL, 'To Do', '20261218', TIMESTAMPTZ '2026-10-06 12:00+10'),

    (9605::bigint, 'AMT-009605', 'Filter combo: AMT, no release',
     'Label AMT; no requesters; no release; Closed. Found by checks 1, 2, 4 and 7.',
     NULL, 'Closed', NULL, TIMESTAMPTZ '2026-10-07 12:00+10'),

    (9606::bigint, 'AMT-009606', 'Filter combo: no labels, no release',
     'No labels or requesters; no release; assigned to cgillespie. Found by checks 2, 4, 5 and 7. Check 5 is the one that used to lose it.',
     'cgillespie', 'To Do', NULL, TIMESTAMPTZ '2026-10-08 12:00+10')
) AS v(id, ticket_number, title, description, assignee, state_label, release, created);

INSERT INTO ticket_labels (ticket_id, label_id)
SELECT v.ticket_id, l.id
FROM (VALUES
    (9601::bigint, 'AMT'),
    (9602::bigint, 'AMT'), (9602::bigint, 'MC'),
    (9603::bigint, 'MC'),
    (9605::bigint, 'AMT')
) AS v(ticket_id, label_name)
JOIN label l ON l.name = v.label_name;

INSERT INTO ticket_external_requestors
    (id, version, ticket_id, external_requestor_id, date_requested, created, modified, created_by, modified_by)
SELECT v.id, 0, v.ticket_id, r.id, v.date_requested, v.created, NULL, 'seed', 'seed'
FROM (VALUES
    (9601::bigint, 9601::bigint, 'TGA',      DATE '2026-09-29', TIMESTAMPTZ '2026-10-01 12:00+10'),
    (9602::bigint, 9602::bigint, 'TGA',      DATE '2026-09-30', TIMESTAMPTZ '2026-10-02 12:00+10'),
    (9603::bigint, 9602::bigint, 'Hospital', DATE '2026-09-30', TIMESTAMPTZ '2026-10-02 12:00+10'),
    (9604::bigint, 9603::bigint, 'Hospital', DATE '2026-10-02', TIMESTAMPTZ '2026-10-05 12:00+10')
) AS v(id, ticket_id, requestor_name, date_requested, created)
JOIN external_requestor r ON r.name = v.requestor_name;

-- ---------------------------------------------------------------------------------------------
-- Saved filters in the format the backlog wrote before #2062: the quick search stored as three
-- "or" conditions, and labels "Not Equals" with "Match All".
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket_filters (id, version, name, filter, created, modified, created_by, modified_by)
VALUES
    (9601, 0, 'Seed 2062: old quick search and title', '{
      "orderCondition": null,
      "searchConditions": [
        {"key": "ticketNumber",  "operation": "=", "condition": "or",  "value": "Filter combo"},
        {"key": "title",         "operation": "=", "condition": "or",  "value": "Filter combo"},
        {"key": "comments.text", "operation": "=", "condition": "or",  "value": "Filter combo"},
        {"key": "title",         "operation": "=", "condition": "and", "value": "no release"}
      ]}', NOW(), NOW(), 'seed', 'seed'),

    (9602, 0, 'Seed 2062: old missing at least one', '{
      "orderCondition": null,
      "searchConditions": [
        {"key": "ticketNumber",  "operation": "=",  "condition": "or",  "value": "Filter combo"},
        {"key": "title",         "operation": "=",  "condition": "or",  "value": "Filter combo"},
        {"key": "comments.text", "operation": "=",  "condition": "or",  "value": "Filter combo"},
        {"key": "labels.name",   "operation": "!=", "condition": "and", "valueIn": ["AMT", "MC"]}
      ]}', NOW(), NOW(), 'seed', 'seed');

COMMIT;
