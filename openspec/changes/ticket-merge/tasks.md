## 1. Database — Migration

- [x] 1.1 Re-derive the next free Flyway version across all refs: `git fetch --all && git log --all --name-only --pretty=format: -- 'api/src/main/resources/db/migration/**' | grep -oE 'V1_[0-9]+' | sort -t_ -k2 -n | tail -1`
- [ ] 1.2 Run `mvn clean` so stale `V1_41`/`V1_42` files in `api/target/classes` from another branch are not applied by Flyway
- [x] 1.3 Create `api/src/main/resources/db/migration/postgresql/V1_45__comment_merged_from_ticket_number.sql` adding nullable `merged_from_ticket_number varchar(255)` to `comment` and to `comment_aud`, with comments explaining why the ticket number is stored rather than a foreign key

## 2. Backend — DTOs in `common`

- [x] 2.1 Create `common/src/main/java/au/gov/digitalhealth/tickets/MergeSide.java` enum with `RETAINED` and `DISCARDED`
- [x] 2.2 Create `common/src/main/java/au/gov/digitalhealth/tickets/MergeBlockerType.java` enum with `PRODUCTS`, `BULK_PRODUCT_ACTIONS`, `TASK_ASSOCIATION`, `RETAINED_TICKET_CLOSED`, `DUPLICATE_ADDITIONAL_FIELD_TYPE`
- [x] 2.3 Create `common/src/main/java/au/gov/digitalhealth/tickets/MergeBlockerDto.java` record carrying the type, a human-readable detail and the offending item names
- [x] 2.4 Create `common/src/main/java/au/gov/digitalhealth/tickets/AdditionalFieldMergeChoice.java` record keyed by additional field **type id** and a `MergeSide`
- [x] 2.5 Create `common/src/main/java/au/gov/digitalhealth/tickets/AdditionalFieldConflictDto.java` record carrying the type id, name, display name and both values
- [x] 2.6 Create `common/src/main/java/au/gov/digitalhealth/tickets/MergeAssociationDto.java` record describing an association that will be re-pointed or dropped
- [x] 2.7 Create `common/src/main/java/au/gov/digitalhealth/tickets/TicketMergeRequest.java` record with `Boolean transferAttachments` (not primitive) normalised to `true` in the compact constructor, and a null-safe `additionalFieldChoices` list
- [x] 2.8 Create `common/src/main/java/au/gov/digitalhealth/tickets/TicketMergePreviewDto.java` record covering retained/discarded tickets, `mergeable`, blockers, conflicts, transfer counts, description-as-comment, requestors, labels, field values, JSON field names copied and dropped, and associations re-pointed and dropped
- [x] 2.9 Add `mergedFromTicketNumber` to `common/src/main/java/au/gov/digitalhealth/tickets/CommentDto.java`
- [x] 2.10 Run `mvn -pl common install -DskipTests -Dims-username=x -Dims-password=x`

## 3. Backend — Entity and exception

- [x] 3.1 Add `@Column(name = "merged_from_ticket_number") private String mergedFromTicketNumber;` to `api/src/main/java/au/gov/digitalhealth/tickets/models/Comment.java`
- [x] 3.2 Extend `Comment.of` so a copied comment keeps its origin
- [x] 3.3 Add a code comment to `CommentController.createComment` and `updateComment` recording that they build from `getText()` only, so a client can never set or clear the merge origin
- [x] 3.4 Create `api/src/main/java/au/gov/digitalhealth/lingo/exception/TicketMergeBlockedProblem.java` extending `LingoProblem` with status 409, carrying the blocker list in the `ProblemDetail` properties map
- [x] 3.5 Add merge message constants to `common/src/main/java/au/gov/digitalhealth/lingo/exception/ErrorMessages.java`

## 4. Backend — Merge service

- [x] 4.1 Create `api/src/main/java/au/gov/digitalhealth/tickets/service/TicketMergeService.java` with a private `MergePlan` value object and a pure `computePlan(...)` method that performs no mutation
- [x] 4.2 Implement validation: reject equal ids (400), missing tickets (404), a closed retained ticket, and products, bulk product actions or a task association on the discarded ticket (409, naming them). Query the repositories rather than initialising the lazy collections
- [x] 4.3 Build the per-type additional field maps with an explicit fold, raising a 409 naming the ticket and field on a duplicate type rather than letting `Collectors.toMap` throw
- [x] 4.4 Validate the supplied conflict choices cover exactly the conflicting types, with no duplicates and no choices for non-conflicting types
- [x] 4.5 Pre-compute the retained ticket's existing association neighbour ids in one query, before any mutation, so no query autoflushes a half-mutated state inside the loop
- [x] 4.6 Implement `preview(...)` as `@Transactional(readOnly = true)` mapping the plan to `TicketMergePreviewDto`, returning 200 with blockers rather than throwing
- [x] 4.7 Implement `merge(...)` as `@Transactional`, applying the plan in order: labels, additional field values, external requestors, JSON fields, associations, comments, description-as-comment, attachments
- [x] 4.8 Union labels by adding the discarded ticket's label entities to the retained ticket's set; do not clear the discarded ticket's labels
- [x] 4.9 Resolve additional field values by add/remove on the retained ticket's set only — never call `setValueOf`, because shared-value and LIST rows are referenced by other tickets
- [x] 4.10 Reconcile external requestors by creating new rows on the retained ticket and updating the surviving row's date to the earlier non-null value; never re-point or remove the discarded ticket's rows (cascade ALL with orphanRemoval plus a unique constraint)
- [x] 4.11 Copy JSON fields the retained ticket lacks as new rows; keep the retained value on a name collision and record the dropped name in the plan
- [x] 4.12 Re-point ticket associations to the retained ticket, deleting those between the two merging tickets and those duplicating an existing neighbour; iterate a snapshot copy of each collection
- [x] 4.13 Move comments by setting the ticket and the origin, adding to the retained ticket's list, then clearing the discarded ticket's list
- [x] 4.14 Create the description-as-comment with an explicit `commentRepository.save(...)` — `Ticket.comments` has no PERSIST cascade — and skip it when the description is blank or is empty rich-text markup
- [x] 4.15 Transfer attachments by re-pointing and clearing the discarded collection when requested; never call `deleteAttachmentFiles` for a transferred attachment
- [x] 4.16 Save the retained ticket, call `flush()` explicitly so every child-moving update reaches the database while the discarded ticket still exists, then delegate to `TicketServiceImpl.deleteTicket`
- [x] 4.17 Return the merged retained ticket as `TicketDtoExtended` from inside the transaction
- [x] 4.18 Translate `ObjectOptimisticLockingFailureException` into a 409 telling the user to reload

## 5. Backend — Controller

- [x] 5.1 Add `GET /api/tickets/merge/preview` to `TicketController` taking `retainedTicketId`, `discardedTicketId` and an optional `transferAttachments`
- [x] 5.2 Add `POST /api/tickets/merge` to `TicketController` consuming `TicketMergeRequest` and returning `TicketDtoExtended`
- [x] 5.3 Hand-roll the request shape validation in the controller, matching the existing no-`@Valid` style, throwing `LingoProblem` for missing ids and a self-merge

## 6. Backend — History

- [x] 6.1 Add `merged_from_ticket_number` to the comment query in `api/src/main/java/au/gov/digitalhealth/tickets/repository/TicketAuditRepository.java`
- [x] 6.2 Emit "Comment merged from AMT-000000" from `TicketChangeProcessingService.processCommentChange` when the origin is set

## 7. Backend — Compile & Format

- [x] 7.1 Run `mvn compile -Dims-username=x -Dims-password=x` and fix all compilation errors
- [x] 7.2 Run `mvn -pl api com.spotify.fmt:fmt-maven-plugin:format` to fix any formatting drift

## 8. Backend — Tests

- [x] 8.1 Add a `Closed` state, at least two external requestors, an `ARTGID` type with `sharedValue = true`, a `LIST` type with values, and a `Duplicate` label to `api/src/test/java/au/gov/digitalhealth/tickets/DbInitializer.java`
- [x] 8.2 Extend `DbInitializer.clearDb()` to clear `ticket_association`, `bulk_product_action` and `json_field`
- [x] 8.3 Create `api/src/test/java/au/gov/digitalhealth/tickets/controllers/TicketMergeControllerTest.java` extending `TicketTestBaseLocal`
- [x] 8.4 Cover comments and description: all comments transfer tagged, the retained ticket's own stay untagged, a populated description becomes a tagged comment, and a `<p></p>` description creates none
- [x] 8.5 Cover attachments: transfer by default, the file is still on disk afterwards, opting out deletes rows and files, a file shared with another ticket survives, and an absent `transferAttachments` key defaults to transferring
- [x] 8.6 Cover external requestors: a requestor only on the discarded ticket is added, a shared requestor keeps the earlier date with its row id unchanged, and a null date never displaces a known one
- [x] 8.7 Cover additional fields: carry-across, conflict without a choice returns 409, choosing the discarded value then patching the ticket returns 200, a shared ARTGID row is not mutated for a third ticket, and a ticket with two values of one type returns 409
- [x] 8.8 Cover blockers: products, bulk product actions and a task association each return 409 naming the item; the same data on the retained side still merges; a closed retained ticket is refused and a closed discarded ticket is allowed
- [x] 8.9 Cover associations: a link between the two tickets leaves no self-association, third-party associations move in both directions, and a shared third ticket leaves exactly one association
- [x] 8.10 Cover JSON fields: a field the retained ticket lacks is copied, and a name collision keeps the retained value and reports the drop
- [x] 8.11 Cover lifecycle: the discarded ticket is deleted, a blocked merge leaves both tickets byte-identical, preview counts match the observed deltas, preview changes nothing, and preview returns 200 when blocked
- [x] 8.12 Cover history and scale: moved comments appear on the retained ticket's history, and a merge of 200 comments moves them all
- [x] 8.13 Create `api/src/test/java/au/gov/digitalhealth/tickets/controllers/TicketMergeContainerTest.java` extending `TicketTestBaseContainer` proving the migration applies to the published snapshot and one merge succeeds
- [ ] 8.14 Run `mvn -pl api test -Dtest=TicketMergeControllerTest -Dspring.profiles.active=test` with real IMS credentials

## 9. Frontend — Types and API

- [x] 9.1 Add `mergedFromTicketNumber?: string` to the first `Comment` interface in `ui/src/types/tickets/ticket.ts` and delete the duplicate `Comment` declaration
- [x] 9.2 Add `TicketMergeFieldSource`, `TicketMergeAdditionalFieldChoice`, `TicketMergeRequest`, `TicketMergePreview` and blocker types
- [x] 9.3 Add `mergeTicketPair` and `getTicketMergePreview` to `ui/src/api/TicketsService.ts`, following the existing status-check idiom

## 10. Frontend — Shared extraction

- [x] 10.1 Create `ui/src/utils/helpers/tickets/additionalFieldUtils.ts` with `formatAdditionalFieldValue` and `additionalFieldValuesMatch`, comparing DATE values via `Date.parse`
- [x] 10.2 Create `ui/src/pages/tickets/individual/components/AdditionalFieldValueCard.tsx` from the inline card in `TicketFields.tsx`, rendering `displayName` rather than `description`
- [x] 10.3 Move the label and external requestor chip adapters out of `TicketFields.tsx` into `labelUtils.ts` and `externalRequestorUtils.ts`
- [x] 10.4 Update `TicketFields.tsx` to use the extracted helpers and card

## 11. Frontend — Merge logic

- [x] 11.1 Create `ui/src/pages/tickets/components/merge/helpers/ticketMerge.ts` with `defaultMergeDirection`, `directionFor`, `computeAdditionalFieldMerge`, `defaultFieldChoices`, `previewMergedLabels`, `previewMergedExternalRequestors`, `findMergeBlockers`, `ticketsAreAssociated` and `buildMergeRequest`
- [x] 11.2 Key field comparison on `additionalFieldType.name`, never `displayName`, and treat a closed ticket as ineligible to be retained in `directionFor`
- [x] 11.3 Create `ui/src/pages/tickets/components/merge/helpers/ticketMerge.test.ts` covering direction default and tie-break, the three conflict outcomes including DATE equality, choice defaults, request building, requestor dedupe preserving `dateRequested`, blocker detection and association detection

## 12. Frontend — Components

- [x] 12.1 Add an optional `maxSelection` prop to `ui/src/pages/tickets/components/grid/TicketsBacklogView.tsx`, cap `isSelectable`, set `showSelectAll` accordingly, and guard `onSelectionChange`
- [x] 12.2 Allow closed tickets to be selected while in merge mode only
- [x] 12.3 Create `ui/src/hooks/api/tickets/useMergeTicketPair.tsx` with a paired full-ticket fetch built on `getTicketByTicketNumberOptions` and a merge mutation with no `onError` snackbar
- [x] 12.4 Create `ui/src/pages/tickets/components/merge/MergeAdditionalFieldChoice.tsx` as a fully controlled component
- [x] 12.5 Create `ui/src/pages/tickets/components/merge/MergeTicketsModal.tsx` taking ticket numbers rather than selected rows, with direction toggle, blocker and association alerts, comment, attachment, label, requestor and field sections, and a confirm that opens `WarningModal`
- [x] 12.6 Create `ui/src/pages/tickets/components/merge/MergeTicketsBar.tsx` showing the selection count, a chip per selected ticket, and preview and cancel actions
- [x] 12.7 Wire merge mode into `ui/src/pages/tickets/TicketsBacklog.tsx`: mutually exclusive with bulk edit, a toolbar button, the bar, the modal, `mergeMode` in the header `useMemo` deps, and a post-merge `refresh()`
- [x] 12.8 Fix the duplicated `data-testid` on the backlog Refresh button to `backlog-refresh`
- [x] 12.9 Render the "Merged from" chip in `ui/src/pages/tickets/individual/components/comments/Comment.tsx`

## 13. Frontend — Lint & Type-check

- [x] 13.1 Run `npx tsc --noEmit` in `ui/` and fix any type errors
- [x] 13.2 Run `cd ui && npm run lint` and fix any ESLint warnings (zero tolerance)
- [x] 13.3 Run `cd ui && npm run prettier`, using `npm run makeitpretty` to auto-fix
- [x] 13.4 Run `cd ui && npm test`

## 14. Frontend — End to end

- [x] 14.1 Add `interceptMergeTickets` to `ui/cypress/support/commands.ts` and declare it in `ui/cypress/index.d.ts`
- [ ] 14.2 Create `ui/cypress/e2e/TicketMergeSpec.cy.ts` covering entering merge mode, the selection cap disabling a third checkbox, the default direction, overriding it, cancelling without change, confirming, the discarded ticket disappearing, and the transferred comment showing its origin

## 15. Manual verification

- [ ] 15.1 Seed the local database at `localhost:5431` with two mergeable tickets carrying comments, attachments, requestors and a conflicting additional field
- [ ] 15.2 Drive the flow by hand: default direction, override, discard attachments, resolve a conflict, cancel, and a blocked merge

## 16. Changelog

- [x] 16.1 Add a bullet to `CHANGELOG.md` under `## [Unreleased]` describing the merge feature, referencing `(#1960)`, matching the existing bare-bullet style of that section

## Not yet done

These need credentials or a running stack that was not available in the implementing session:

- 8.14 `TicketMergeControllerTest` has never been executed. `TicketTestBase.initAuth` authenticates
  against the real UAT IMS server, so the suite needs valid `ims-username` / `ims-password`; with
  placeholder values every test fails in `@BeforeEach` with a 404 before reaching any merge code.
- 14.2 The Cypress spec has never been executed - it needs the app running against a real backend.
- 15.1, 15.2 Manual verification. The seed is written (`scripts/seed/ticket-merge-seed.sql`) but the
  local database on port 5431 was not running, so it has not been loaded or run against.
