-- Seed data for trying out the fix for clearing a ticket's task in bulk edit (ncts-tooling#140).
--
-- Before the fix, choosing "Delete" in the Task box of the backlog's Bulk Edit unlinked the task
-- from the ticket but left the task's row behind, still pointing at the ticket. Deleting or merging
-- that ticket then failed with "It looks like we're having issues", and adding a task back said the
-- task already existed.
--
-- Six tickets, numbered from their ids as the app
-- numbers tickets: AMT-009901 to AMT-009906. Each description says what to do and what should
-- happen.
--   AMT-009901, AMT-009902 and AMT-009906 are linked to a task in the ordinary way, so you can
--     clear the task in Bulk Edit yourself and then delete, re-link or merge.
--   AMT-009903 and AMT-009904 hold the leftover row that the old bulk edit wrote: the ticket shows
--     no task, but a task row still points at it. This is what the tickets on UAT and production look like.
--   AMT-009905 is the ticket the others are merged into.
--
-- The links use a task that already exists in this database (falling back to AUAMT-462). The app
-- sweeps every 30 seconds for links to tasks the authoring platform no longer has and removes them,
-- so a made-up task id would vanish before you could test. If the links disappear anyway, the task
-- has gone from the authoring platform: re-run this seed after linking any real task to a ticket.
--
-- Order matters for AMT-009903 and AMT-009904. Migration V1_47 deletes leftover rows when the app
-- starts, so start the app on this branch once before seeding. If you seed first, the start-up removes
-- their leftover rows - which is itself a check that the migration works (both tickets then have no
-- task row at all) - and you re-run the seed to test the delete and merge.
--
-- Re-runnable. Everything it writes lives in the 9900-9999 id band, and the teardown at the top
-- removes exactly that band.
--
-- Run it with:
--   ./scripts/seed/seed-local-db.sh task-association-clear-seed.sql
--
-- Timestamps are written at +10 (Australia/Brisbane, the default snomio.timezone) around midday, so
-- the calendar day they render on does not depend on how the reader's zone is configured.

\set ON_ERROR_STOP on

BEGIN;

-- ---------------------------------------------------------------------------------------------
-- Teardown. Unlink tickets first: ticket and task_association point at each other.
-- ---------------------------------------------------------------------------------------------
UPDATE ticket SET task_association_id = NULL WHERE id BETWEEN 9900 AND 9999;
DELETE FROM task_association WHERE id BETWEEN 9900 AND 9999 OR ticket_id BETWEEN 9900 AND 9999;
DELETE FROM comment_aud      WHERE ticket_id BETWEEN 9900 AND 9999;
DELETE FROM comment          WHERE ticket_id BETWEEN 9900 AND 9999;
DELETE FROM ticket_aud       WHERE id BETWEEN 9900 AND 9999;
DELETE FROM ticket           WHERE id BETWEEN 9900 AND 9999;

-- ---------------------------------------------------------------------------------------------
-- Tickets. State and ticket type are looked up by name, so a database whose ids differ still loads.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket
    (id, version, ticket_number, title, description, state_id, ticket_type_id,
     created, modified, created_by, modified_by)
SELECT v.id, 0, v.ticket_number, v.title, v.description,
       (SELECT id FROM state WHERE label = 'To Do'),
       (SELECT id FROM ticket_type WHERE name = 'Author Product'),
       TIMESTAMPTZ '2026-12-02 12:00+10', TIMESTAMPTZ '2026-12-02 12:00+10', 'seed', 'seed'
FROM (VALUES
    (9901::bigint, 'AMT-009901', 'Clear the task in Bulk Edit, then delete',
     '<p>This ticket is linked to a task.</p>'
     '<ol><li>In the backlog, tick this ticket, select <strong>Bulk Edit</strong>, choose <strong>Delete</strong> in the Task box and save.</li>'
     '<li>Open the ticket. It shows no task.</li>'
     '<li>Select <strong>Delete Ticket</strong>.</li></ol>'
     '<p><strong>Expected:</strong> the ticket is deleted. Before the fix this failed with "It looks like we''re having issues".</p>'),

    (9902, 'AMT-009902', 'Clear the task in Bulk Edit, then link a task again',
     '<p>This ticket is linked to a task.</p>'
     '<ol><li>Clear its task in <strong>Bulk Edit</strong> as for AMT-009901.</li>'
     '<li>Link a task to it again, either from the ticket or through Bulk Edit.</li></ol>'
     '<p><strong>Expected:</strong> the task is linked. Before the fix the ticket said the task already existed, or Bulk Edit failed.</p>'),

    (9903, 'AMT-009903', 'Old leftover task row, delete',
     '<p>This ticket shows no task, but a task row left by the old bulk edit still points at it, as on UAT and production.</p>'
     '<p>Select <strong>Delete Ticket</strong>.</p>'
     '<p><strong>Expected:</strong> the ticket is deleted. Before the fix this failed with "It looks like we''re having issues".</p>'),

    (9904, 'AMT-009904', 'Old leftover task row, merge',
     '<p>This ticket shows no task, but a task row left by the old bulk edit still points at it.</p>'
     '<p>Merge this ticket into AMT-009905 with <strong>Merge Tickets</strong>, keeping AMT-009905.</p>'
     '<p><strong>Expected:</strong> the merge has no task blocker and succeeds; this ticket is gone. Before the fix the merge failed at the last step.</p>'),

    (9905, 'AMT-009905', 'Merge target',
     '<p>Keep this ticket when merging AMT-009904 or AMT-009906 into it. It has no task.</p>'),

    (9906, 'AMT-009906', 'Clear the task in Bulk Edit, then merge',
     '<p>This ticket is linked to a task, which blocks merging it away.</p>'
     '<ol><li>Clear its task in <strong>Bulk Edit</strong> as for AMT-009901.</li>'
     '<li>Merge this ticket into AMT-009905, keeping AMT-009905.</li></ol>'
     '<p><strong>Expected:</strong> the merge succeeds and this ticket is gone.</p>')
) AS v(id, ticket_number, title, description);

-- ---------------------------------------------------------------------------------------------
-- Task links. 9901, 9902 and 9906 are linked from both ends, as the app links them. 9903 and
-- 9904 get only the task row, the shape the old bulk edit left behind.
-- ---------------------------------------------------------------------------------------------
INSERT INTO task_association (id, version, ticket_id, task_id, created, modified, created_by, modified_by)
SELECT v.ticket_id, 0, v.ticket_id,
       COALESCE((SELECT task_id FROM task_association WHERE id < 9000 ORDER BY id DESC LIMIT 1),
                'AUAMT-462'),
       TIMESTAMPTZ '2026-12-02 12:00+10', TIMESTAMPTZ '2026-12-02 12:00+10', 'seed', 'seed'
FROM (VALUES (9901::bigint), (9902), (9903), (9904), (9906)) AS v(ticket_id);

UPDATE ticket SET task_association_id = id WHERE id IN (9901, 9902, 9906);

COMMIT;
