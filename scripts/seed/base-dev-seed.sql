-- General-purpose seed for a freshly rebuilt local database: a small, realistic backlog to test
-- features against, rather than a fixture for one issue.
--
-- What it writes:
--   * 3 iterations: one completed, one active (covers today, 30/09/2026) and one upcoming.
--   * 4 labels and 4 external requestors, each with a colour the UI knows.
--   * 24 tickets, AMT-009501 to AMT-009524. Every state, priority bucket and assignee is used at
--     least twice, and a few tickets have no priority, assignee or iteration, so blank filters
--     and "unassigned" views have something to show.
--   * Due dates on about half of the tickets, some overdue, some later.
--   * Labels, external requestors (with the date requested), ARTG IDs and start dates on a
--     spread of tickets.
--   * Comments on a handful of tickets, and three ticket-to-ticket associations.
--
-- Re-runnable. This seed owns ids 9500-9599 in every table it writes to. Labels, requestors and
-- iterations have unique names, so they are inserted ON CONFLICT (name) DO NOTHING and looked up
-- by name: the seed still loads if another seed or the app already created one with that name.
-- The teardown also removes the links the app made to these rows (comments, labels, requestors,
-- associations), but never the app's own tickets.
--
-- Run it with scripts/seed/seed-local-db.sh, or directly:
--   psql "postgresql://postgres@localhost:5431/snomio" -f scripts/seed/base-dev-seed.sql
--
-- Timestamps are written at +10 (Australia/Brisbane, the default snomio.timezone) around midday, so
-- the calendar day they render on does not depend on the reader's time zone.

\set ON_ERROR_STOP on

BEGIN;

-- ---------------------------------------------------------------------------------------------
-- Teardown. Links first, then the tickets, then the reference rows they pointed at.
-- ---------------------------------------------------------------------------------------------
DELETE FROM ticket_association
 WHERE id BETWEEN 9500 AND 9599
    OR ticket_source_id BETWEEN 9500 AND 9599
    OR ticket_target_id BETWEEN 9500 AND 9599;
DELETE FROM comment                        WHERE id BETWEEN 9500 AND 9599 OR ticket_id BETWEEN 9500 AND 9599;
DELETE FROM ticket_labels                  WHERE ticket_id BETWEEN 9500 AND 9599 OR label_id BETWEEN 9500 AND 9599;
DELETE FROM ticket_external_requestors
 WHERE id BETWEEN 9500 AND 9599
    OR ticket_id BETWEEN 9500 AND 9599
    OR external_requestor_id BETWEEN 9500 AND 9599;
DELETE FROM ticket_additional_field_values
 WHERE ticket_id BETWEEN 9500 AND 9599 OR additional_field_value_id BETWEEN 9500 AND 9599;
DELETE FROM additional_field_value         WHERE id BETWEEN 9500 AND 9599;
DELETE FROM ticket_aud                     WHERE id BETWEEN 9500 AND 9599;
DELETE FROM ticket                         WHERE id BETWEEN 9500 AND 9599;
UPDATE ticket SET iteration_id = NULL      WHERE iteration_id BETWEEN 9500 AND 9599;
DELETE FROM iteration                      WHERE id BETWEEN 9500 AND 9599;
DELETE FROM label                          WHERE id BETWEEN 9500 AND 9599;
DELETE FROM external_requestor             WHERE id BETWEEN 9500 AND 9599;

-- ---------------------------------------------------------------------------------------------
-- Reference data.
-- ---------------------------------------------------------------------------------------------
INSERT INTO iteration
    (id, version, name, start_date, end_date, active, completed, created, modified, created_by, modified_by)
VALUES
    (9501, 0, '20260925', TIMESTAMPTZ '2026-06-29 12:00+10', TIMESTAMPTZ '2026-09-25 12:00+10', FALSE, TRUE,  NOW(), NOW(), 'seed', 'seed'),
    (9502, 0, '20261218', TIMESTAMPTZ '2026-09-28 12:00+10', TIMESTAMPTZ '2026-12-18 12:00+10', TRUE,  FALSE, NOW(), NOW(), 'seed', 'seed'),
    (9503, 0, '20270319', TIMESTAMPTZ '2026-12-21 12:00+10', TIMESTAMPTZ '2027-03-19 12:00+10', FALSE, FALSE, NOW(), NOW(), 'seed', 'seed')
ON CONFLICT (name) DO NOTHING;

-- Colours are the hex values of ui/src/types/ColorCode.ts.
INSERT INTO label
    (id, version, name, description, display_color, created, modified, created_by, modified_by)
VALUES
    (9501, 0, 'Urgent',      'Needs to be authored ahead of the normal queue', '#F04134', NOW(), NOW(), 'seed', 'seed'),
    (9502, 0, 'Needs Info',  'Waiting on more information from the requestor', '#FFBF00', NOW(), NOW(), 'seed', 'seed'),
    (9503, 0, 'Paediatric',  'Paediatric formulation or pack',                 '#00A2AE', NOW(), NOW(), 'seed', 'seed'),
    (9504, 0, 'Device',      'Medical device rather than a medicine',          '#ce93d8', NOW(), NOW(), 'seed', 'seed')
ON CONFLICT (name) DO NOTHING;

INSERT INTO external_requestor
    (id, version, name, description, display_color, created, modified, created_by, modified_by)
VALUES
    (9501, 0, 'TGA',      'Therapeutic Goods Administration', '#00A2AE', NOW(), NOW(), 'seed', 'seed'),
    (9502, 0, 'PBS',      'Pharmaceutical Benefits Scheme',   '#00A854', NOW(), NOW(), 'seed', 'seed'),
    (9503, 0, 'Sponsor',  'Product sponsor',                  '#ff9800', NOW(), NOW(), 'seed', 'seed'),
    (9504, 0, 'Hospital', 'Hospital pharmacy',                '#ce93d8', NOW(), NOW(), 'seed', 'seed')
ON CONFLICT (name) DO NOTHING;

-- ---------------------------------------------------------------------------------------------
-- Tickets. State, priority, schedule, type and iteration are resolved by name, so the seed
-- survives a database whose ids differ from a freshly migrated one.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket
    (id, version, ticket_number, title, description, assignee, due_date,
     state_id, priority_bucket_id, schedule_id, iteration_id, ticket_type_id,
     created, modified, created_by, modified_by)
SELECT v.id, 0, v.ticket_number, v.title, v.description, v.assignee, v.due_date,
       (SELECT id FROM state WHERE label = v.state_label),
       (SELECT id FROM priority_bucket WHERE name = v.priority),
       (SELECT id FROM schedule WHERE name = v.schedule),
       (SELECT id FROM iteration WHERE name = v.iteration),
       (SELECT id FROM ticket_type WHERE name = 'Author Product'),
       v.created, v.created + INTERVAL '2 days', 'seed', 'seed'
FROM (VALUES
    -- To Do
    (9501::bigint, 'AMT-009501', 'Paracetamol 500 mg tablet, 100 pack',
     '<p>New pack size for an existing product. Only the pack concepts should be new.</p>',
     'cgillespie', DATE '2026-10-10', 'To Do', '1', 'None', '20261218', TIMESTAMPTZ '2026-09-01 12:00+10'),
    (9502::bigint, 'AMT-009502', 'Amoxicillin 250 mg/5 mL oral suspension',
     '<p>Paediatric suspension. Check the strength is expressed per 5 mL.</p>',
     'jsmith', NULL, 'To Do', '2', 'S4', '20261218', TIMESTAMPTZ '2026-09-03 12:00+10'),
    (9503::bigint, 'AMT-009503', 'Blood glucose test strips',
     '<p>Device ticket. No active ingredients.</p>',
     NULL, NULL, 'To Do', NULL, 'None', NULL, TIMESTAMPTZ '2026-09-08 12:00+10'),
    (9504::bigint, 'AMT-009504', 'Oxycodone 5 mg modified release tablet',
     '<p>Schedule 8. Needs a second reviewer before release.</p>',
     'mchen', DATE '2026-09-20', 'To Do', '1', 'S8', '20261218', TIMESTAMPTZ '2026-08-20 12:00+10'),

    -- Validation/First Review
    (9505::bigint, 'AMT-009505', 'Ibuprofen 200 mg capsule, 24 pack',
     '<p>Liquid-filled capsule. Dose form differs from the tablet.</p>',
     'cgillespie', NULL, 'Validation/First Review', '3', 'S2', '20261218', TIMESTAMPTZ '2026-08-25 12:00+10'),
    (9506::bigint, 'AMT-009506', 'Salbutamol 100 microgram/actuation inhaler',
     '<p>Pressurised inhaler with 200 doses.</p>',
     'jsmith', DATE '2026-10-31', 'Validation/First Review', '2', 'S3', '20261218', TIMESTAMPTZ '2026-08-28 12:00+10'),

    -- Review
    (9507::bigint, 'AMT-009507', 'Cetirizine 10 mg tablet',
     '<p>Brand change from the sponsor. The name has changed but the product has not.</p>',
     'mchen', NULL, 'Review', '4', 'S2', '20261218', TIMESTAMPTZ '2026-08-11 12:00+10'),
    (9508::bigint, 'AMT-009508', 'Metformin 1 g extended release tablet',
     '<p>New strength of an existing product.</p>',
     'cgillespie', DATE '2026-10-05', 'Review', '1', 'S4', '20261218', TIMESTAMPTZ '2026-08-14 12:00+10'),
    (9509::bigint, 'AMT-009509', 'Children''s paracetamol 120 mg/5 mL oral liquid',
     '<p>Paediatric oral liquid, 100 mL bottle with a dosing syringe.</p>',
     NULL, NULL, 'Review', '3', 'S2', NULL, TIMESTAMPTZ '2026-09-10 12:00+10'),

    -- Second Review/Author
    (9510::bigint, 'AMT-009510', 'Atorvastatin 40 mg tablet, 30 pack',
     '<p>Returned by the second reviewer: the unit of use is wrong.</p>',
     'jsmith', DATE '2026-09-25', 'Second Review/Author', '2', 'S4', '20261218', TIMESTAMPTZ '2026-07-30 12:00+10'),
    (9511::bigint, 'AMT-009511', 'Insulin glargine 100 units/mL pen',
     '<p>Pre-filled pen, 5 pack.</p>',
     'mchen', NULL, 'Second Review/Author', '1', 'S4', '20261218', TIMESTAMPTZ '2026-08-05 12:00+10'),

    -- Awaiting Confirmation
    (9512::bigint, 'AMT-009512', 'Omeprazole 20 mg capsule',
     '<p>Waiting on the sponsor to confirm the ARTG entry.</p>',
     'cgillespie', DATE '2026-10-15', 'Awaiting Confirmation', '3', 'S4', '20261218', TIMESTAMPTZ '2026-08-18 12:00+10'),
    (9513::bigint, 'AMT-009513', 'Adhesive wound dressing 10 cm x 10 cm',
     '<p>Device. Waiting on the sponsor for the pack contents.</p>',
     NULL, NULL, 'Awaiting Confirmation', NULL, 'None', NULL, TIMESTAMPTZ '2026-09-12 12:00+10'),

    -- Reopened
    (9514::bigint, 'AMT-009514', 'Sertraline 50 mg tablet',
     '<p>Reopened: the preferred term needs correcting after release.</p>',
     'jsmith', DATE '2026-10-02', 'Reopened', '1', 'S4', '20261218', TIMESTAMPTZ '2026-06-15 12:00+10'),
    (9515::bigint, 'AMT-009515', 'Morphine 10 mg/mL injection',
     '<p>Reopened: the container type was recorded as a vial but it is an ampoule.</p>',
     'mchen', NULL, 'Reopened', '2', 'S8', '20261218', TIMESTAMPTZ '2026-06-20 12:00+10'),

    -- Resolved
    (9516::bigint, 'AMT-009516', 'Loratadine 10 mg tablet',
     '<p>Authored and reviewed. Waiting for the release.</p>',
     'cgillespie', NULL, 'Resolved', '3', 'S2', '20260925', TIMESTAMPTZ '2026-07-02 12:00+10'),
    (9517::bigint, 'AMT-009517', 'Clopidogrel 75 mg tablet',
     '<p>Authored and reviewed.</p>',
     'jsmith', DATE '2026-09-18', 'Resolved', '2', 'S4', '20260925', TIMESTAMPTZ '2026-07-09 12:00+10'),
    (9518::bigint, 'AMT-009518', 'Sodium chloride 0.9% intravenous infusion',
     '<p>New 1 L bag.</p>',
     'mchen', NULL, 'Resolved', '4', 'None', '20260925', TIMESTAMPTZ '2026-07-15 12:00+10'),

    -- Closed
    (9519::bigint, 'AMT-009519', 'Aspirin 100 mg tablet',
     '<p>Released in 20260925.</p>',
     'cgillespie', NULL, 'Closed', '3', 'S2', '20260925', TIMESTAMPTZ '2026-06-01 12:00+10'),
    (9520::bigint, 'AMT-009520', 'Aspirin 100 mg tablet (raised again)',
     '<p>Duplicate of AMT-009519, closed without authoring.</p>',
     NULL, NULL, 'Closed', NULL, 'S2', NULL, TIMESTAMPTZ '2026-06-10 12:00+10'),
    (9521::bigint, 'AMT-009521', 'Fluticasone 50 microgram nasal spray',
     '<p>Released in 20260925.</p>',
     'jsmith', NULL, 'Closed', '4', 'S3', '20260925', TIMESTAMPTZ '2026-06-05 12:00+10'),

    -- Planned for the next iteration
    (9522::bigint, 'AMT-009522', 'Rivaroxaban 20 mg tablet',
     '<p>Planned for the next iteration.</p>',
     'mchen', DATE '2027-01-29', 'To Do', '2', 'S4', '20270319', TIMESTAMPTZ '2026-09-20 12:00+10'),
    (9523::bigint, 'AMT-009523', 'Adrenaline 300 microgram auto-injector',
     '<p>Paediatric and adult strengths are separate products.</p>',
     'cgillespie', DATE '2027-02-12', 'To Do', '1', 'S3', '20270319', TIMESTAMPTZ '2026-09-22 12:00+10'),
    (9524::bigint, 'AMT-009524', 'Nicotine 21 mg/24 hours patch',
     '<p>Not yet triaged.</p>',
     NULL, NULL, 'To Do', NULL, 'S2', NULL, TIMESTAMPTZ '2026-09-29 12:00+10')
) AS v(id, ticket_number, title, description, assignee, due_date, state_label, priority, schedule,
       iteration, created);

-- ---------------------------------------------------------------------------------------------
-- Labels and external requestors.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket_labels (ticket_id, label_id)
SELECT v.ticket_id, l.id
FROM (VALUES
    (9501::bigint, 'Urgent'), (9504::bigint, 'Urgent'), (9514::bigint, 'Urgent'),
    (9512::bigint, 'Needs Info'), (9513::bigint, 'Needs Info'),
    (9502::bigint, 'Paediatric'), (9509::bigint, 'Paediatric'), (9523::bigint, 'Paediatric'),
    (9503::bigint, 'Device'), (9513::bigint, 'Device'),
    (9520::bigint, 'Duplicate')
) AS v(ticket_id, label_name)
JOIN label l ON l.name = v.label_name;

INSERT INTO ticket_external_requestors
    (id, version, ticket_id, external_requestor_id, date_requested, created, modified, created_by, modified_by)
SELECT v.id, 0, v.ticket_id, r.id, v.date_requested, v.created, NULL, 'seed', 'seed'
FROM (VALUES
    (9501::bigint, 9501::bigint, 'TGA',      DATE '2026-08-29', TIMESTAMPTZ '2026-09-01 12:00+10'),
    (9502::bigint, 9501::bigint, 'Sponsor',  DATE '2026-08-30', TIMESTAMPTZ '2026-09-01 12:00+10'),
    (9503::bigint, 9502::bigint, 'Hospital', DATE '2026-09-02', TIMESTAMPTZ '2026-09-03 12:00+10'),
    (9504::bigint, 9504::bigint, 'TGA',      DATE '2026-08-19', TIMESTAMPTZ '2026-08-20 12:00+10'),
    (9505::bigint, 9504::bigint, 'PBS',      DATE '2026-08-19', TIMESTAMPTZ '2026-08-20 12:00+10'),
    (9506::bigint, 9506::bigint, 'PBS',      DATE '2026-08-27', TIMESTAMPTZ '2026-08-28 12:00+10'),
    (9507::bigint, 9507::bigint, 'Sponsor',  DATE '2026-08-10', TIMESTAMPTZ '2026-08-11 12:00+10'),
    (9508::bigint, 9508::bigint, 'TGA',      DATE '2026-08-13', TIMESTAMPTZ '2026-08-14 12:00+10'),
    (9509::bigint, 9511::bigint, 'PBS',      DATE '2026-08-04', TIMESTAMPTZ '2026-08-05 12:00+10'),
    (9510::bigint, 9512::bigint, 'Sponsor',  DATE '2026-08-17', TIMESTAMPTZ '2026-08-18 12:00+10'),
    (9511::bigint, 9515::bigint, 'Hospital', DATE '2026-06-19', TIMESTAMPTZ '2026-06-20 12:00+10'),
    (9512::bigint, 9517::bigint, 'PBS',      DATE '2026-07-08', TIMESTAMPTZ '2026-07-09 12:00+10'),
    (9513::bigint, 9519::bigint, 'TGA',      DATE '2026-05-29', TIMESTAMPTZ '2026-06-01 12:00+10'),
    (9514::bigint, 9522::bigint, 'TGA',      DATE '2026-09-18', TIMESTAMPTZ '2026-09-20 12:00+10')
) AS v(id, ticket_id, requestor_name, date_requested, created)
JOIN external_requestor r ON r.name = v.requestor_name;

-- ---------------------------------------------------------------------------------------------
-- Additional fields: ARTG IDs (NUMBER) and start dates (DATE, stored as ISO timestamps, which is
-- what the date picker writes).
-- ---------------------------------------------------------------------------------------------
INSERT INTO additional_field_value
    (id, version, additional_field_type_id, value_of, created, modified, created_by, modified_by)
SELECT v.id, 0, (SELECT id FROM additional_field_type WHERE name = v.type_name), v.value_of,
       NOW(), NOW(), 'seed', 'seed'
FROM (VALUES
    (9501::bigint, 'ARTGID',    '395001'),
    (9502::bigint, 'ARTGID',    '395002'),
    (9503::bigint, 'ARTGID',    '395003'),
    (9504::bigint, 'ARTGID',    '395004'),
    (9505::bigint, 'ARTGID',    '395005'),
    (9506::bigint, 'ARTGID',    '395006'),
    (9511::bigint, 'StartDate', '2026-09-01T02:00:00.000Z'),
    (9512::bigint, 'StartDate', '2026-08-15T02:00:00.000Z'),
    (9513::bigint, 'StartDate', '2026-07-01T02:00:00.000Z')
) AS v(id, type_name, value_of);

INSERT INTO ticket_additional_field_values (ticket_id, additional_field_value_id)
VALUES
    (9501, 9501), (9504, 9502), (9507, 9503), (9508, 9504), (9512, 9505), (9519, 9506),
    (9501, 9511), (9508, 9512), (9519, 9513);

-- ---------------------------------------------------------------------------------------------
-- Comments.
-- ---------------------------------------------------------------------------------------------
INSERT INTO comment (id, version, ticket_id, text, created, modified, created_by, modified_by)
VALUES
    (9501, 0, 9501, '<p>Checked the ARTG entry. Only the pack size is new.</p>',
     TIMESTAMPTZ '2026-09-02 12:00+10', TIMESTAMPTZ '2026-09-02 12:00+10', 'cgillespie', 'cgillespie'),
    (9502, 0, 9501, '<p>Sponsor confirmed the pack size by email.</p>',
     TIMESTAMPTZ '2026-09-04 12:00+10', TIMESTAMPTZ '2026-09-04 12:00+10', 'jsmith', 'jsmith'),
    (9503, 0, 9510, '<p>The unit of use should be tablet, not blister. Back to the author.</p>',
     TIMESTAMPTZ '2026-09-12 12:00+10', TIMESTAMPTZ '2026-09-12 12:00+10', 'mchen', 'mchen'),
    (9504, 0, 9512, '<p>Asked the sponsor to confirm the ARTG ID. No reply yet.</p>',
     TIMESTAMPTZ '2026-09-15 12:00+10', TIMESTAMPTZ '2026-09-15 12:00+10', 'cgillespie', 'cgillespie'),
    (9505, 0, 9514, '<p>Reopened after release: the preferred term is missing the strength.</p>',
     TIMESTAMPTZ '2026-09-22 12:00+10', TIMESTAMPTZ '2026-09-22 12:00+10', 'jsmith', 'jsmith'),
    (9506, 0, 9520, '<p>Duplicate of AMT-009519. Closing.</p>',
     TIMESTAMPTZ '2026-06-11 12:00+10', TIMESTAMPTZ '2026-06-11 12:00+10', 'cgillespie', 'cgillespie');

-- ---------------------------------------------------------------------------------------------
-- Ticket-to-ticket associations.
-- ---------------------------------------------------------------------------------------------
INSERT INTO ticket_association
    (id, version, ticket_source_id, ticket_target_id, created, modified, created_by, modified_by)
VALUES
    (9501, 0, 9520, 9519, TIMESTAMPTZ '2026-06-11 12:00+10', TIMESTAMPTZ '2026-06-11 12:00+10', 'seed', 'seed'),
    (9502, 0, 9509, 9501, TIMESTAMPTZ '2026-09-10 12:00+10', TIMESTAMPTZ '2026-09-10 12:00+10', 'seed', 'seed'),
    (9503, 0, 9523, 9504, TIMESTAMPTZ '2026-09-22 12:00+10', TIMESTAMPTZ '2026-09-22 12:00+10', 'seed', 'seed');

COMMIT;
