-- Seed data for exercising ticket merging against a local database.
--
-- Covers the cases the merge turns on: the default direction, an additional field conflict the
-- author has to resolve, a shared ARTG ID value that must be relinked rather than rewritten, a
-- requester on both tickets with different request dates, a pair already linked to each other,
-- and a ticket carrying authored products so the merge is refused in one direction but not the
-- other.
--
-- Re-runnable. Everything it writes lives in the 9100-9199 id band, and the teardown at the top
-- removes exactly that band, so rows created through the app are never touched. The band is
-- bounded at both ends deliberately: the due-date seed occupies 9201-9212, so an unbounded
-- lower-only teardown would delete another seed's data.
--
-- Run it with:
--   psql "postgresql://postgres@localhost:5431/snomio" -f scripts/seed/ticket-merge-seed.sql
--
-- Timestamps are written at +10 (Australia/Brisbane, the default snomio.timezone) around midday, so
-- the calendar day they render on does not depend on how the reader's zone is configured.

\set ON_ERROR_STOP on

BEGIN;

-- ---------------------------------------------------------------------------------------------
-- Teardown. Ordered so no foreign key is left dangling.
-- ---------------------------------------------------------------------------------------------
DELETE FROM ticket_external_requestors_aud      WHERE ticket_id BETWEEN 9100 AND 9199;
DELETE FROM ticket_external_requestors          WHERE ticket_id BETWEEN 9100 AND 9199;
DELETE FROM ticket_additional_field_values_aud  WHERE ticket_id BETWEEN 9100 AND 9199;
DELETE FROM ticket_additional_field_values      WHERE ticket_id BETWEEN 9100 AND 9199;
DELETE FROM ticket_labels_aud                   WHERE ticket_id BETWEEN 9100 AND 9199;
DELETE FROM ticket_labels                       WHERE ticket_id BETWEEN 9100 AND 9199;
DELETE FROM ticket_association                  WHERE ticket_source_id BETWEEN 9100 AND 9199
                                                   OR ticket_target_id BETWEEN 9100 AND 9199;
DELETE FROM json_field                          WHERE ticket_id BETWEEN 9100 AND 9199;
DELETE FROM product                             WHERE ticket_id BETWEEN 9100 AND 9199;
DELETE FROM comment_aud                         WHERE ticket_id BETWEEN 9100 AND 9199;
DELETE FROM comment                             WHERE ticket_id BETWEEN 9100 AND 9199;
DELETE FROM attachment                          WHERE ticket_id BETWEEN 9100 AND 9199;
DELETE FROM ticket_aud                          WHERE id BETWEEN 9100 AND 9199;
DELETE FROM ticket                              WHERE id BETWEEN 9100 AND 9199;
DELETE FROM additional_field_value              WHERE id BETWEEN 9100 AND 9199;

-- ---------------------------------------------------------------------------------------------
-- Tickets. Created dates are deliberately ordered so the default direction - newer merged into
-- older - is visible without the author changing anything.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket
    (id, version, ticket_number, title, description, assignee, state_id, ticket_type_id,
     created, modified, created_by, modified_by)
SELECT v.id, 0, v.ticket_number, v.title, v.description, v.assignee,
       (SELECT id FROM state WHERE label = v.state_label),
       (SELECT id FROM ticket_type WHERE name = 'Author Product'),
       v.created, v.created, 'seed', 'seed'
FROM (VALUES
    -- Pair A: the straightforward merge. MERGE-002 is newer, so it is discarded by default.
    (9101::bigint, 'MERGE-001', 'Add new strength for Paracetamol',
     '<p>The original request. This description stays exactly as it is.</p>',
     'cgillespie', 'To Do', TIMESTAMPTZ '2026-03-01 12:00+10'),

    (9102, 'MERGE-002', 'Paracetamol new strength (duplicate)',
     '<p>Duplicate request. This becomes a comment on MERGE-001, tagged with MERGE-002.</p>',
     'cgillespie', 'To Do', TIMESTAMPTZ '2026-05-14 12:00+10'),

    -- Pair B: both carry an ARTG ID and a start date, so the author has to resolve two conflicts.
    (9103, 'MERGE-003', 'Ibuprofen pack size',
     '<p>Holds ARTG ID 111111 and a start date of 01/02/2026.</p>',
     'cgillespie', 'To Do', TIMESTAMPTZ '2026-02-10 12:00+10'),

    (9104, 'MERGE-004', 'Ibuprofen pack size (raised again)',
     '<p>Holds ARTG ID 222222 and a start date of 09/09/2026.</p>',
     'cgillespie', 'To Do', TIMESTAMPTZ '2026-06-20 12:00+10'),

    -- Holds the same ARTG ID value row as MERGE-004. Resolving the conflict in favour of
    -- MERGE-004 must leave this ticket's ARTG ID untouched.
    (9105, 'MERGE-005', 'Unrelated ticket sharing an ARTG ID',
     '<p>Shares ARTG ID 222222. Nothing here should change when MERGE-003 and MERGE-004 merge.</p>',
     'cgillespie', 'To Do', TIMESTAMPTZ '2026-01-05 12:00+10'),

    -- Pair C: already linked to each other, and the newer one carries authored products, so the
    -- default direction is refused and flipping it is the remedy.
    (9106, 'MERGE-006', 'Amoxicillin capsule',
     '<p>Linked to MERGE-007.</p>',
     'cgillespie', 'To Do', TIMESTAMPTZ '2026-04-02 12:00+10'),

    (9107, 'MERGE-007', 'Amoxicillin capsule (has authored products)',
     '<p>Carries two products, so this ticket cannot be the one discarded.</p>',
     'cgillespie', 'To Do', TIMESTAMPTZ '2026-07-18 12:00+10'),

    -- Pair D: a closed duplicate. It can be merged away, but cannot be the ticket kept.
    (9108, 'MERGE-008', 'Cetirizine tablet',
     '<p>Open, and older. This is the one to keep.</p>',
     'cgillespie', 'To Do', TIMESTAMPTZ '2026-03-20 12:00+10'),

    (9109, 'MERGE-009', 'Cetirizine tablet (closed as duplicate)',
     '<p>Closed. Merging it away is the whole point of allowing closed tickets to be discarded.</p>',
     'cgillespie', 'Closed', TIMESTAMPTZ '2026-08-01 12:00+10')
) AS v(id, ticket_number, title, description, assignee, state_label, created);

-- ---------------------------------------------------------------------------------------------
-- Comments on the tickets that will be discarded, so the transfer and its "Merged from" tag are
-- visible afterwards.
-- ---------------------------------------------------------------------------------------------
INSERT INTO comment (id, version, ticket_id, text, created, modified, created_by, modified_by)
VALUES
    (9101, 0, 9102, '<p>First comment on the duplicate. Should move to MERGE-001.</p>',
     TIMESTAMPTZ '2026-05-14 13:00+10', TIMESTAMPTZ '2026-05-14 13:00+10', 'seed', 'seed'),
    (9102, 0, 9102, '<p>Second comment on the duplicate, so ordering is visible.</p>',
     TIMESTAMPTZ '2026-05-15 09:00+10', TIMESTAMPTZ '2026-05-15 09:00+10', 'seed', 'seed'),
    (9103, 0, 9101, '<p>A comment that was already on MERGE-001. It must stay untagged.</p>',
     TIMESTAMPTZ '2026-03-02 09:00+10', TIMESTAMPTZ '2026-03-02 09:00+10', 'seed', 'seed'),
    (9104, 0, 9109, '<p>A comment on the closed duplicate.</p>',
     TIMESTAMPTZ '2026-08-01 14:00+10', TIMESTAMPTZ '2026-08-01 14:00+10', 'seed', 'seed');

-- ---------------------------------------------------------------------------------------------
-- Additional field values.
--
-- 9101/9102 are the conflicting ARTG IDs; 9102 is deliberately shared between MERGE-004 and
-- MERGE-005, because ARTGID is a shared-value type and the merge must relink rather than rewrite
-- it. 9103/9104 are the conflicting start dates.
-- ---------------------------------------------------------------------------------------------
INSERT INTO additional_field_value
    (id, version, additional_field_type_id, value_of, created, modified, created_by, modified_by)
SELECT v.id, 0,
       (SELECT id FROM additional_field_type WHERE name = v.type_name),
       v.value_of, v.created, v.created, 'seed', 'seed'
FROM (VALUES
    (9101::bigint, 'ARTGID',    '111111',     TIMESTAMPTZ '2026-02-10 12:00+10'),
    (9102,         'ARTGID',    '222222',     TIMESTAMPTZ '2026-06-20 12:00+10'),
    (9103,         'StartDate', '2026-02-01', TIMESTAMPTZ '2026-02-10 12:00+10'),
    (9104,         'StartDate', '2026-09-09', TIMESTAMPTZ '2026-06-20 12:00+10'),
    -- Held only by MERGE-002, so it carries across with no decision to make.
    (9105,         'StartDate', '2026-05-01', TIMESTAMPTZ '2026-05-14 12:00+10')
) AS v(id, type_name, value_of, created)
WHERE EXISTS (SELECT 1 FROM additional_field_type WHERE name = v.type_name);

INSERT INTO ticket_additional_field_values (ticket_id, additional_field_value_id)
SELECT v.ticket_id, v.value_id
FROM (VALUES
    (9103::bigint, 9101::bigint),  -- MERGE-003 ARTG 111111
    (9103,         9103),          -- MERGE-003 start date 01/02/2026
    (9104,         9102),          -- MERGE-004 ARTG 222222  (conflict)
    (9104,         9104),          -- MERGE-004 start date 09/09/2026 (conflict)
    (9105,         9102),          -- MERGE-005 shares the same ARTG value row
    (9102,         9105)           -- MERGE-002 start date, carried across with no conflict
) AS v(ticket_id, value_id)
WHERE EXISTS (SELECT 1 FROM additional_field_value WHERE id = v.value_id);

-- ---------------------------------------------------------------------------------------------
-- Labels, so the union is visible. MERGE-002 carries one MERGE-001 does not.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket_labels (ticket_id, label_id)
SELECT v.ticket_id, l.id
FROM (VALUES
    (9101::bigint, 'ARTG Cancelled'),
    (9102,         'ARTG Cancelled'),
    (9102,         'Duplicate')
) AS v(ticket_id, label_name)
JOIN label l ON l.name = v.label_name;

-- ---------------------------------------------------------------------------------------------
-- External requesters. TGA is on both sides of pair A with different request dates, so the
-- earlier one should survive; PBS is only on the discarded ticket, so it is added outright.
--
-- Joined by name, so a requester or label this database does not have is skipped rather than
-- failing the load.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket_external_requestors
    (id, version, ticket_id, external_requestor_id, date_requested, created, modified,
     created_by, modified_by)
SELECT v.id, 0, v.ticket_id, er.id, v.date_requested, v.created, v.created, 'seed', 'seed'
FROM (VALUES
    (9101::bigint, 9101::bigint, 'TGA',  DATE '2026-06-01', TIMESTAMPTZ '2026-03-01 12:00+10'),
    (9102,         9102,         'TGA',  DATE '2026-01-15', TIMESTAMPTZ '2026-05-14 12:00+10'),
    (9103,         9102,         'PBS',  DATE '2026-05-10', TIMESTAMPTZ '2026-05-14 12:00+10')
) AS v(id, ticket_id, requestor_name, date_requested, created)
JOIN external_requestor er ON er.name = v.requestor_name;

-- ---------------------------------------------------------------------------------------------
-- Pair C: the two tickets are linked to each other, and the newer one carries products.
--
-- The link must disappear with the discarded ticket rather than becoming a ticket linked to
-- itself. The products make the default direction (discard the newer MERGE-007) refuse, so the
-- author has to flip the direction - which is exactly the workflow the override exists for.
-- ---------------------------------------------------------------------------------------------
-- ticket_association carries no description column - V1_1 declared one, a later migration
-- dropped it - so the link is just the two ticket ids.
INSERT INTO ticket_association
    (id, version, ticket_source_id, ticket_target_id, created, modified, created_by, modified_by)
VALUES
    (9101, 0, 9106, 9107,
     TIMESTAMPTZ '2026-07-18 12:00+10', TIMESTAMPTZ '2026-07-18 12:00+10', 'seed', 'seed');

INSERT INTO product
    (id, version, ticket_id, name, concept_id, package_details, created, modified,
     created_by, modified_by)
VALUES
    (9101, 0, 9107, 'Amoxicillin 500mg capsule', NULL, '{}'::json,
     TIMESTAMPTZ '2026-07-18 13:00+10', TIMESTAMPTZ '2026-07-18 13:00+10', 'seed', 'seed'),
    (9102, 0, 9107, 'Amoxicillin 250mg capsule', NULL, '{}'::json,
     TIMESTAMPTZ '2026-07-18 13:05+10', TIMESTAMPTZ '2026-07-18 13:05+10', 'seed', 'seed');

COMMIT;

-- ---------------------------------------------------------------------------------------------
-- What to try, once loaded:
--
--   MERGE-001 + MERGE-002  the plain case. Confirm MERGE-002 is discarded by default, that both
--                          its comments and its description arrive on MERGE-001 tagged
--                          "Merged from MERGE-002", that the TGA request date moves back to
--                          15/01/2026, that PBS and the Duplicate label are added, and that
--                          MERGE-001's own description and comment are untouched.
--
--   MERGE-003 + MERGE-004  two conflicts to resolve. Take MERGE-004's ARTG ID, then check
--                          MERGE-005 still reads 222222 - the shared value row must be relinked,
--                          not rewritten.
--
--   MERGE-006 + MERGE-007  blocked in the default direction by MERGE-007's two products. Flip the
--                          direction and it proceeds; afterwards neither ticket is linked to
--                          itself.
--
--   MERGE-008 + MERGE-009  a closed duplicate. MERGE-009 can be discarded, but the direction
--                          control must refuse to keep it.
-- ---------------------------------------------------------------------------------------------
