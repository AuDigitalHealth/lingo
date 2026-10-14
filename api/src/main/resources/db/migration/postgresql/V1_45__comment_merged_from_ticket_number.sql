-- Records the ticket a comment came from when two tickets were merged, so the UI can render the
-- origin as a chip rather than the merge prepending "Merged from AMT-000000" into the comment body.
-- Keeping the tag out of `text` means it survives the author editing the comment, and it cannot be
-- forged by a client: CommentController builds comments from CommentDto.getText() alone, so only
-- TicketMergeService ever writes this column.
--
-- Stores the ticketNumber (e.g. AMT-000123) rather than a ticket_id foreign key, because the merge
-- deletes the source ticket row - an FK would immediately dangle - and the number is the identifier
-- users actually recognise.
ALTER TABLE comment ADD COLUMN merged_from_ticket_number varchar(255);

-- The _aud mirror stays nullable: envers writes delete-revision rows with null data columns, and
-- every comment predating the merge feature has no origin ticket.
ALTER TABLE comment_aud ADD COLUMN merged_from_ticket_number varchar(255);
