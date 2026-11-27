-- Seed data for trying out ticket cloning (#2083) against a local database.
--
-- Three tickets. The first two each carry every kind of information a clone copies: labels, a release, a
-- priority, a schedule, an assignee, a due date, external requesters with request dates, additional
-- fields (a shared ARTG ID, a list value, an ordinary date) and a JSON field, plus comments and an
-- attachment for the optional checkboxes. One is open and one is closed, because a clone keeps the
-- original's status.
--
-- Re-runnable. Everything it writes lives in the 9800-9899 id band, and the teardown at the top
-- removes exactly that band. Clones made from these tickets through the app get ordinary ids and
-- are left alone, apart from their link back to a seed ticket, which the teardown removes.
--
-- Run it with:
--   ./scripts/seed/seed-local-db.sh ticket-clone-seed.sql
--
-- The attachment is a database row only; there is no file behind it, so opening it fails. That is
-- fine here: what is being checked is that the clone gets its own row pointing at the same file.
--
-- Timestamps are written at +10 (Australia/Brisbane, the default snomio.timezone) around midday, so
-- the calendar day they render on does not depend on how the reader's zone is configured.

\set ON_ERROR_STOP on

BEGIN;

-- ---------------------------------------------------------------------------------------------
-- Teardown. Ordered so no foreign key is left dangling.
-- ---------------------------------------------------------------------------------------------
DELETE FROM ticket_external_requestors_aud      WHERE ticket_id BETWEEN 9800 AND 9899;
DELETE FROM ticket_external_requestors          WHERE ticket_id BETWEEN 9800 AND 9899;
DELETE FROM ticket_additional_field_values_aud  WHERE ticket_id BETWEEN 9800 AND 9899;
DELETE FROM ticket_additional_field_values      WHERE ticket_id BETWEEN 9800 AND 9899;
DELETE FROM ticket_labels_aud                   WHERE ticket_id BETWEEN 9800 AND 9899;
DELETE FROM ticket_labels                       WHERE ticket_id BETWEEN 9800 AND 9899;
DELETE FROM ticket_association                  WHERE ticket_source_id BETWEEN 9800 AND 9899
                                                   OR ticket_target_id BETWEEN 9800 AND 9899;
DELETE FROM json_field                          WHERE ticket_id BETWEEN 9800 AND 9899;
DELETE FROM comment_aud                         WHERE ticket_id BETWEEN 9800 AND 9899;
DELETE FROM comment                             WHERE ticket_id BETWEEN 9800 AND 9899;
DELETE FROM attachment                          WHERE ticket_id BETWEEN 9800 AND 9899;
DELETE FROM ticket_aud                          WHERE id BETWEEN 9800 AND 9899;
DELETE FROM ticket                              WHERE id BETWEEN 9800 AND 9899;
-- A clone links the shared ARTG ID row too, so only unlinked seed values can go.
DELETE FROM additional_field_value              WHERE id BETWEEN 9800 AND 9899
    AND id NOT IN (SELECT additional_field_value_id FROM ticket_additional_field_values);
DELETE FROM iteration                           WHERE id BETWEEN 9800 AND 9899
    AND id NOT IN (SELECT iteration_id FROM ticket WHERE iteration_id IS NOT NULL);

-- ---------------------------------------------------------------------------------------------
-- A release of its own, so the clone's release is easy to recognise.
-- ---------------------------------------------------------------------------------------------
INSERT INTO iteration (id, version, name, start_date, end_date, active, completed,
                       created, modified, created_by, modified_by)
VALUES (9801, 0, 'Seed clone release', TIMESTAMPTZ '2026-12-01 12:00+10',
        TIMESTAMPTZ '2026-12-31 12:00+10', true, false,
        TIMESTAMPTZ '2026-11-01 12:00+10', TIMESTAMPTZ '2026-11-01 12:00+10', 'seed', 'seed')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------------------------
-- Tickets. State, priority and schedule are looked up by name, so a database whose ids differ
-- still loads; a name this database lacks leaves that field blank rather than failing.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket
    (id, version, ticket_number, title, description, assignee, state_id, ticket_type_id,
     iteration_id, priority_bucket_id, schedule_id, due_date,
     created, modified, created_by, modified_by)
SELECT v.id, 0, v.ticket_number, v.title, v.description, 'cgillespie',
       (SELECT id FROM state WHERE label = v.state_label),
       (SELECT id FROM ticket_type WHERE name = 'Author Product'),
       9801,
       (SELECT id FROM priority_bucket WHERE name = v.priority_name),
       (SELECT id FROM schedule WHERE name = v.schedule_name),
       v.due_date,
       v.created, v.created, 'seed', 'seed'
FROM (VALUES
    (9801::bigint, 'CLONE-001', 'Paracetamol 665 mg modified release tablet',
     '<p><strong>Open ticket to clone.</strong> Select the copy icon at the top of this drawer and clone it.</p>'
     '<p>The new ticket should be called <em>Cloned - Paracetamol 665 mg modified release tablet</em> and show:</p>'
     '<ul><li>Status To Do, assignee cgillespie, release Seed clone release, priority 1, schedule S2, due date 20/12/2026</li>'
     '<li>Labels Urgent and Paediatric</li>'
     '<li>Requesters TGA (requested 03/03/2026) and PBS (requested 10/04/2026)</li>'
     '<li>ARTG ID 987654, AMT flag PBS, ARTG start date 01/07/2026</li>'
     '<li>A link back to CLONE-001 under associations</li></ul>'
     '<p>Its two comments and one attachment are only copied if you tick those boxes. Copied ones keep their author (seed) and date (04/03/2026, 05/03/2026; attachment 03/03/2026), not yours and today''s. This description is copied as is.</p>',
     'To Do', '1', 'S2', DATE '2026-12-20', TIMESTAMPTZ '2026-03-03 12:00+10'),

    (9802, 'CLONE-002', 'Amoxicillin 875 mg tablet (closed)',
     '<p><strong>Closed ticket to clone.</strong> A clone keeps the original''s status, so its clone is closed too.</p>'
     '<p>It holds an effective date stored as 2026-02-01, a format the app does not accept as input. '
     'The clone must still succeed and show the same date.</p>'
     '<p>Expect: status Closed, label Needs Info, requester Sponsor (requested 15/01/2026), one comment.</p>',
     'Closed', '3', 'S3', DATE '2026-02-28', TIMESTAMPTZ '2026-01-15 12:00+10'),

    (9803, 'CLONE-003',
     rpad('Long title to clone: adding "Cloned - " in front would take it past the 255 characters a title can hold ', 250, '.'),
     '<p><strong>Long title.</strong> Its title is 250 characters, so "Cloned - " plus it would be too long.</p>'
     '<p>Clone it: the dialog should warn you and show the new title in a box, with <em>Clone Ticket</em> '
     'unavailable until the title is 255 characters or fewer. Shorten it and clone; the new ticket has the title you typed.</p>',
     'To Do', '2', 'S2', NULL::date, TIMESTAMPTZ '2026-03-10 12:00+10')
) AS v(id, ticket_number, title, description, state_label, priority_name, schedule_name,
       due_date, created);

-- ---------------------------------------------------------------------------------------------
-- Labels and external requesters, joined by name so a missing one is skipped.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket_labels (ticket_id, label_id)
SELECT v.ticket_id, l.id
FROM (VALUES
    (9801::bigint, 'Urgent'),
    (9801,         'Paediatric'),
    (9802,         'Needs Info')
) AS v(ticket_id, label_name)
JOIN label l ON l.name = v.label_name;

INSERT INTO ticket_external_requestors
    (id, version, ticket_id, external_requestor_id, date_requested, created, modified,
     created_by, modified_by)
SELECT v.id, 0, v.ticket_id, er.id, v.date_requested, v.created, v.created, 'seed', 'seed'
FROM (VALUES
    (9801::bigint, 9801::bigint, 'TGA',     DATE '2026-03-03', TIMESTAMPTZ '2026-03-03 12:00+10'),
    (9802,         9801,         'PBS',     DATE '2026-04-10', TIMESTAMPTZ '2026-04-10 12:00+10'),
    (9803,         9802,         'Sponsor', DATE '2026-01-15', TIMESTAMPTZ '2026-01-15 12:00+10')
) AS v(id, ticket_id, requestor_name, date_requested, created)
JOIN external_requestor er ON er.name = v.requestor_name;

-- ---------------------------------------------------------------------------------------------
-- Additional fields. 9801 is a shared-value ARTG ID, so the clone links this same row; the dates
-- are ordinary values, so the clone gets its own copies. The AMT flag reuses whatever PBS list
-- value the database already has.
-- ---------------------------------------------------------------------------------------------
INSERT INTO additional_field_value
    (id, version, additional_field_type_id, value_of, created, modified, created_by, modified_by)
SELECT v.id, 0, t.id, v.value_of, v.created, v.created, 'seed', 'seed'
FROM (VALUES
    (9801::bigint, 'ARTGID',        '987654',                   TIMESTAMPTZ '2026-03-03 12:00+10'),
    (9802,         'StartDate',     '2026-06-30T14:00:00.000Z', TIMESTAMPTZ '2026-03-03 12:00+10'),
    (9803,         'EffectiveDate', '2026-02-01',               TIMESTAMPTZ '2026-01-15 12:00+10')
) AS v(id, type_name, value_of, created)
JOIN additional_field_type t ON t.name = v.type_name
ON CONFLICT (id) DO NOTHING;

INSERT INTO ticket_additional_field_values (ticket_id, additional_field_value_id)
SELECT v.ticket_id, v.value_id
FROM (VALUES
    (9801::bigint, 9801::bigint),
    (9801,         9802),
    (9802,         9803)
) AS v(ticket_id, value_id)
WHERE EXISTS (SELECT 1 FROM additional_field_value WHERE id = v.value_id);

INSERT INTO ticket_additional_field_values (ticket_id, additional_field_value_id)
SELECT 9801, v.id
FROM additional_field_value v
JOIN additional_field_type t ON t.id = v.additional_field_type_id
WHERE t.name = 'AMTFlags' AND v.value_of = 'PBS'
LIMIT 1;

-- ---------------------------------------------------------------------------------------------
-- JSON field, comments and an attachment.
-- ---------------------------------------------------------------------------------------------
INSERT INTO json_field (id, version, ticket_id, name, value, created, modified, created_by, modified_by)
VALUES
    (9801, 0, 9801, 'Seed Notes', '{"note": "copied to the clone as its own row"}'::jsonb,
     TIMESTAMPTZ '2026-03-03 12:00+10', TIMESTAMPTZ '2026-03-03 12:00+10', 'seed', 'seed');

INSERT INTO comment (id, version, ticket_id, text, created, modified, created_by, modified_by)
VALUES
    (9801, 0, 9801, '<p>First comment. Copied only when Copy comments is ticked.</p>',
     TIMESTAMPTZ '2026-03-04 12:00+10', TIMESTAMPTZ '2026-03-04 12:00+10', 'seed', 'seed'),
    (9802, 0, 9801, '<p>Second comment, so you can check the order is kept.</p>',
     TIMESTAMPTZ '2026-03-05 12:00+10', TIMESTAMPTZ '2026-03-05 12:00+10', 'seed', 'seed'),
    (9803, 0, 9802, '<p>The only comment on the closed ticket.</p>',
     TIMESTAMPTZ '2026-01-16 12:00+10', TIMESTAMPTZ '2026-01-16 12:00+10', 'seed', 'seed');

INSERT INTO attachment
    (id, version, ticket_id, filename, description, location, length, sha256,
     attachment_type_id, created, modified, created_by, modified_by)
VALUES
    (9801, 0, 9801, 'seed-carton-photo.png', 'seed-carton-photo.png',
     '98/01/9801000000000000000000000000000000000000000000000000000000000000', 1024,
     '9801000000000000000000000000000000000000000000000000000000000000',
     (SELECT id FROM attachment_type WHERE mime_type = 'image/png' LIMIT 1),
     TIMESTAMPTZ '2026-03-03 12:00+10', TIMESTAMPTZ '2026-03-03 12:00+10', 'seed', 'seed');

COMMIT;

-- ---------------------------------------------------------------------------------------------
-- What to try, once loaded:
--
--   CLONE-001  Clone with both boxes unticked: compare the clone with the list in the description;
--              it has no comments or attachments. Clone again with both ticked: two comments in
--              the same order and seed-carton-photo.png. Edit a clone's ARTG start date and check
--              CLONE-001's is unchanged.
--
--   CLONE-003  Clone a ticket whose title is too long for the prefix: shorten it in the dialog.
--
--   CLONE-002  Clone a closed ticket. The clone is closed too, and its effective date reads the
--              same as the original's.
-- ---------------------------------------------------------------------------------------------
