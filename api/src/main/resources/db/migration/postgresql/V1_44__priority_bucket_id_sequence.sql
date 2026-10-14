-- V1_14 inserted the original priorities with explicit ids and never advanced the id sequence, so on
-- a database built from the migrations a new priority collides with one of them (duplicate key on
-- priority_bucket_pkey) until the sequence has passed them. Nothing created priorities from the UI
-- before the Edit Priorities page (#1949), which is how it surfaced. Move the sequence past the
-- highest id in use; where it is already ahead, this only closes the gap.
SELECT setval(pg_get_serial_sequence('priority_bucket', 'id'),
              COALESCE((SELECT MAX(id) FROM priority_bucket), 0) + 1,
              false);
