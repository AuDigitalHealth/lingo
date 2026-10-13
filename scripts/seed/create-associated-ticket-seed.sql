-- Seed data for exercising "Create New Ticket" in the Add Ticket Association screen (issue #1953).
--
-- Open AMT-009401, click "Add Association", then "Create New Ticket". Enter a title and submit.
-- Expected: both dialogs close, a success message names the new ticket, you stay on AMT-009401, and
-- the new ticket appears under "Linked to" beneath the AMT-009402 row that is already there.
--
-- AMT-009402 is pre-linked so the search in the same dialog still shows it as disabled ("already
-- associated"), which proves the new button did not disturb the existing flow. AMT-009403 is
-- unlinked, so it can still be linked the old way through the search box.
--
-- Re-runnable. This seed owns ids 9400-9499 in ticket and ticket_association. The teardown also
-- removes associations the app created from these tickets, but not the tickets the app created:
-- those get normal ids and are left alone, like every other row created through the app.
--
-- Run it with scripts/seed/seed-local-db.sh, or directly:
--   psql "postgresql://postgres@localhost:5431/snomio" -f scripts/seed/create-associated-ticket-seed.sql

\set ON_ERROR_STOP on

BEGIN;

-- ---------------------------------------------------------------------------------------------
-- Teardown.
-- ---------------------------------------------------------------------------------------------
DELETE FROM ticket_association_aud
 WHERE id BETWEEN 9400 AND 9499
    OR id IN (SELECT id FROM ticket_association
               WHERE ticket_source_id BETWEEN 9400 AND 9499
                  OR ticket_target_id BETWEEN 9400 AND 9499);
DELETE FROM ticket_association
 WHERE id BETWEEN 9400 AND 9499
    OR ticket_source_id BETWEEN 9400 AND 9499
    OR ticket_target_id BETWEEN 9400 AND 9499;
DELETE FROM ticket_aud WHERE id BETWEEN 9400 AND 9499;
DELETE FROM ticket     WHERE id BETWEEN 9400 AND 9499;

-- ---------------------------------------------------------------------------------------------
-- Tickets. State and ticket type are resolved by label, so the seed survives differing ids.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket
    (id, version, ticket_number, title, description,
     state_id, ticket_type_id, created, modified, created_by, modified_by)
SELECT v.id, 0, v.ticket_number, v.title, v.description,
       (SELECT id FROM state WHERE label = v.state_label),
       (SELECT id FROM ticket_type ORDER BY id LIMIT 1),
       v.created, v.created, 'seed', 'seed'
FROM (VALUES
    (9401::bigint, 'AMT-009401',
     'Create associated ticket: start here',
     'Open Add Association, then Create New Ticket. The new ticket should appear under "Linked to" and you should stay on this ticket.',
     'To Do', TIMESTAMPTZ '2026-09-29 12:00+10'),

    (9402::bigint, 'AMT-009402',
     'Create associated ticket: already linked',
     'Linked from AMT-009401. Should show as disabled in the Add Association search.',
     'To Do', TIMESTAMPTZ '2026-09-29 12:05+10'),

    (9403::bigint, 'AMT-009403',
     'Create associated ticket: not linked',
     'Not linked to anything. Can still be linked from AMT-009401 through the search box.',
     'Review', TIMESTAMPTZ '2026-09-29 12:10+10')
) AS v(id, ticket_number, title, description, state_label, created);

INSERT INTO ticket_association
    (id, version, ticket_source_id, ticket_target_id, created, modified, created_by, modified_by)
VALUES
    (9401, 0, 9401, 9402, TIMESTAMPTZ '2026-09-29 12:15+10', TIMESTAMPTZ '2026-09-29 12:15+10',
     'seed', 'seed');

COMMIT;
