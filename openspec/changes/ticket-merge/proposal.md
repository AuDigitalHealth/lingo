## Why

Terminology authors regularly receive the same request twice, most often as two externally-raised tickets imported from the same registry. The only way to deal with a duplicate today is to label it `Duplicate` and close it, which leaves a redundant record in the backlog and splits one request's history across two tickets: comments on one, attachments on the other, and two requesters each with their own request date.

## What Changes

- **New merge action in the backlog**: an author selects exactly two tickets, picks which one is retained, previews what will transfer, and confirms. The discarded ticket is deleted.
- **Default direction**: the newer ticket is merged into the older one; the author can override which ticket is retained.
- **Comments and description transfer**: all comments move to the retained ticket, and the discarded ticket's description becomes a new comment on it. Both carry a "Merged from AMT-000000" origin tag, stored in a new column rather than prepended to the comment body.
- **Attachments transfer by default**, with an option to discard them instead.
- **Requester history is preserved**: the discarded ticket's external requestor and date-requested pairs are added to the retained ticket without overwriting its own, and without an origin tag.
- **Additional field conflicts are resolved by the author**: values carry across when only one ticket holds them, and the author chooses a side when both hold differing values for the same field type.
- **Authoring work blocks the merge**: a discarded ticket carrying products, bulk product actions or a task association is refused, naming what is in the way.
- **Server-side preview endpoint** shares one plan computation with the commit path, so the confirmation dialog cannot drift from what the merge actually does.

## Capabilities

### New Capabilities

- `ticket-merge`: Consolidates two duplicate tickets into one, transferring comments, attachments, requester history, labels and additional field values to the retained ticket and deleting the discarded one.

### Modified Capabilities

<!-- No existing specs are affected at the requirements level. -->

## Impact

- **Database**: New nullable column `merged_from_ticket_number` on `comment` and `comment_aud`; new Flyway migration.
- **Backend — Data model**: `Comment` entity gains `mergedFromTicketNumber`; `Comment.of` extended so copies keep the origin.
- **Backend — API**: New `GET /api/tickets/merge/preview` and `POST /api/tickets/merge` on `TicketController`; new `TicketMergeBlockedProblem` (409) carrying a structured blocker list.
- **Backend — Service**: New `TicketMergeService` holding all merge logic; reuses `TicketServiceImpl.deleteTicket` for the final delete.
- **Backend — DTOs**: New merge request, preview and blocker records in `common`; `CommentDto` gains `mergedFromTicketNumber`.
- **Backend — History**: Transferred comments are labelled "Comment merged from AMT-000000" in the ticket timeline.
- **Frontend — Components**: New merge mode on the backlog with a selection cap of two, a preview modal with direction and conflict controls, and a "Merged from" chip on transferred comments.
- **Frontend — Helpers**: Additional field formatting and the field value card are extracted from `TicketFields` so the preview and the ticket view render identically.
- **Testing**: New backend controller test class, new vitest suite over the pure merge helpers, and a new Cypress spec that introduces the suite's first row-selection coverage.
