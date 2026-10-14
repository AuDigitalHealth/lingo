## Context

Snomio's ticket aggregate is wide: a ticket owns comments, attachments, external requestor associations, JSON fields, ticket associations, products, bulk product actions and a task association, plus many-to-many links to labels and additional field values. Each of those relationships carries a different JPA cascade configuration, and four of the child tables carry unique constraints scoped by `ticket_id`. Merging two tickets means moving children between two parents that are both under optimistic locking and full Envers auditing, which makes the order of operations the dominant design concern rather than the business rules.

The issue as written limited merging to non-ARTG tickets. The product owner removed that restriction, which promotes additional field conflict resolution from an edge case to a core part of the feature: two ARTG tickets can each carry an `ARTGID` value, and the retained ticket must not end up holding two values of the same type.

## Goals / Non-Goals

**Goals:**

- Consolidate two duplicate tickets into one without losing comments, attachments, requester history or field values.
- Make the origin of transferred comments permanently legible, and immune to a later edit of the comment body.
- Show the author exactly what will transfer before anything is written, and guarantee that preview matches the commit.
- Refuse, loudly and specifically, any merge that would destroy authoring work.
- Keep the merge atomic: either everything moves and the discarded ticket is gone, or nothing changed.

**Non-Goals:**

- Merging more than two tickets at a time.
- Preserving the discarded ticket's number as a redirect or tombstone. The audit tables retain its history, but `GET /api/tickets/ticketNumber/{n}/history` will 404 for it.
- Cleaning up the orphaned `additional_field_value` rows that ticket deletion already leaves behind.
- Merging the two tickets' core fields. The retained ticket keeps its own title, state, priority, schedule, release, assignee and due date.

## Decisions

### 1. Move children whose cascade allows it; copy children whose cascade does not

**Decision:** Comments, attachments and ticket associations are re-pointed to the retained ticket and then removed from the discarded ticket's in-memory collection. External requestor associations and JSON fields are never moved; equivalent new rows are created on the retained ticket and the originals die with the discarded ticket.

**Rationale:** The two groups behave in opposite ways and the treatments are not interchangeable.

`comments`, `attachments` and both association collections are `cascade = REMOVE` with no `orphanRemoval`. Re-pointing the child's `ticket` field is not sufficient: if the child is still in the discarded ticket's collection when that ticket is deleted, the cascade removes the child that was just moved. Removing it from the collection is safe precisely because there is no `orphanRemoval`, so the removal does not itself schedule a delete.

`ticketExternalRequestors` and `jsonFields` are `cascade = ALL` with `orphanRemoval = true`. Here removal from the collection *does* schedule a delete regardless of re-pointing, so the child cannot be moved out. Both tables also carry unique constraints scoped by ticket — `uq_ticket_external_requestors (ticket_id, external_requestor_id)` and `json_field (name, ticket_id)` — so re-pointing a row whose counterpart already exists on the retained ticket violates the constraint at flush with no way to order the delete first. This is the same failure `TicketServiceImpl.reconcileExternalRequestors` documents: `TicketExternalRequestor`'s id is IDENTITY generated, so Hibernate must run the insert immediately and cannot defer it behind the queued orphan deletes.

**Alternative considered:** Uniform treatment via native `UPDATE ... SET ticket_id = ?` statements, bypassing the persistence context. Rejected because it desynchronises the loaded entities from the database mid-transaction, and because it writes no Envers revisions, which would make the merge invisible in the ticket history.

### 2. Flush explicitly before deleting the discarded ticket

**Decision:** `ticketRepository.save(retained)` is followed by an explicit `flush()` before `deleteTicket(discardedId)` is called.

**Rationale:** The flush forces every child-moving `UPDATE` to the database while the discarded ticket row still exists, so the foreign keys hold at every instant. Without it nothing has necessarily been written when the delete is queued, and correctness rests entirely on Hibernate's implicit action ordering. That ordering would probably suffice, but it is untestable, undocumented at the call site, and offers no protection against an autoflush interleaving from an intervening query.

### 3. Link and unlink additional field values; never mutate them

**Decision:** Resolving an additional field conflict only ever adds to and removes from the retained ticket's `additionalFieldValues` set. `setValueOf` is never called.

**Rationale:** `AdditionalFieldType.sharedValue` is true for `ARTGID`, and `LIST` types share a fixed catalogue of option rows. In both cases one `additional_field_value` row is referenced by many tickets, so mutating it in place silently rewrites the field on every other ticket pointing at it. `AdditionalFieldService.createTicketAdditionalField` already takes this precaution for the same reason.

**Compatibility:** Because a conflict is resolved by removing the retained value before adding the discarded one, the unenforced one-value-per-type invariant holds by construction. That invariant matters: `TicketServiceImpl.patchTicket` collects field values into a map keyed by type id, and a duplicate key throws `IllegalStateException`, which would make the merged ticket uneditable.

### 4. Detect duplicate field types by folding, not by `Collectors.toMap`

**Decision:** The per-type lookup maps for both tickets are built with an explicit loop that raises a 409 naming the ticket and field when a second value of the same type appears.

**Rationale:** Nothing in the schema prevents a ticket from already holding two values of one type, and such a ticket exists in the wild or it does not — either way the merge must not be the thing that discovers it via an opaque 500. `Collectors.toMap` throws `IllegalStateException: Duplicate key`, and `AdditionalFieldValueRepository.findAllByTicketAndType` returns `Optional` and would throw `NonUniqueResultException`. Folding manually converts a latent 500 into an actionable message.

### 5. Store the comment origin in a column, not in the comment body

**Decision:** A new nullable `merged_from_ticket_number varchar(255)` column on `comment` and `comment_aud` holds the discarded ticket's number. The UI renders it as a chip.

**Rationale:** Prepending "Merged from AMT-000000" into the rich-text body alters the author's content and can be edited or deleted by any user with comment edit rights, so the origin is not durable. A column survives editing and cannot be forged: `CommentController` builds comments from `commentDto.getText()` alone, so no client can set or clear the field through the REST API — only the merge service writes it.

**Alternative considered:** A foreign key to the discarded ticket. Rejected because the merge deletes that ticket, so the key would immediately dangle. The ticket number is also the identifier users recognise.

### 6. Compute the preview server-side, sharing one plan with the commit

**Decision:** `GET /api/tickets/merge/preview` returns a `TicketMergePreviewDto` built from the same private plan computation the commit path uses. It returns 200 even when the merge is blocked; blockers are data in the response, not an error.

**Rationale:** The client cannot compute the preview reliably. `Ticket.products` and `Ticket.bulkProductActions` are `@JsonIgnore` and absent from `TicketDto`, so the blocker check alone would need extra round trips per ticket. More importantly, the rules are subtle — dedupe by requestor keeping the earlier non-null date, per-type conflict detection that must not trip the one-value-per-type invariant, shared-value link-versus-mutate semantics, self-association and duplicate-association detection — and a TypeScript reimplementation would drift from the Java within a release. When it drifts, the symptom is a dialog that promises three comments and moves five.

Returning 200 with blockers lets the dialog render "AMT-000123 cannot be discarded: it has 2 products" as a panel with the action greyed out, rather than parsing a problem response to decide whether to enable a button.

**Alternative considered:** `POST /api/tickets/merge?dryRun=true`. Rejected: a boolean that decides whether a POST writes is a footgun, and one dropped parameter merges instead of previewing.

### 7. A new service class rather than another method on `TicketServiceImpl`

**Decision:** All merge logic lives in a new `TicketMergeService`.

**Rationale:** `TicketServiceImpl` is already 2,352 lines spanning ticket CRUD, the Jira import, product management, ARTG dedupe and the patch path, and it has no test class of its own. Adding roughly 400 lines of merge rules there would make an unreviewable file worse and give the feature no test seam. A dedicated service declares only the collaborators it needs and makes the feature revertable in one file. It reuses `TicketServiceImpl.deleteTicket` for the final delete rather than duplicating the reference-counted attachment file sweep, which is subtle enough that two copies would diverge.

### 8. Optimistic locking only

**Decision:** Both tickets are loaded and saved in one transaction and rely on the existing `@Version` column. No pessimistic locking.

**Rationale:** `SELECT ... FOR UPDATE` over two rows deadlocks as soon as two users merge A into B and B into A at the same moment. Optimistic locking already gives correctness here, and the loser gets a clean 409 telling them to reload. One transaction also means Envers writes a single revision stamped with the merging user, which is what makes the merge legible as one event in the ticket timeline.

### 9. Block on authoring work; drop colliding JSON payloads

**Decision:** Products, bulk product actions and a task association on the discarded ticket block the merge. JSON fields do not: those the retained ticket lacks are copied, and on a name collision the retained ticket's value is kept and the dropped name is reported in the preview.

**Rationale:** Products and bulk product actions are modelling work in progress, and `task_association` is unique on `ticket_id` so two tasks cannot both survive. Silently deleting any of them is unacceptable, and the block is directional — flipping which ticket is retained is often the fix, which is exactly why the direction override exists.

JSON fields are different in kind. They carry registry payloads (`Tga Entry`, `HPRA Entry`) on externally-raised tickets, so nearly every imported duplicate has one and a name collision is the normal case rather than the exception. Blocking on them would make the commonest merge — two duplicate imported tickets — permanently impossible. A duplicate registry payload is redundant rather than lost work, and the dropped copy remains in `json_field_aud`.

### 10. A Closed ticket may be discarded but never retained

**Decision:** The merge refuses a Closed ticket as the retained side, and the backlog relaxes its Closed-row selection block only while in merge mode.

**Rationale:** Duplicates are frequently closed as duplicates, so refusing them outright would exclude the feature's main use case. Merging *into* a closed ticket is the genuinely wrong direction, though: it reopens signed-off work by adding comments and fields to a completed record.

## Risks / Trade-offs

- **[Risk] Flyway version collision.** Three separate branches have each claimed `V1_41` with different content, and the highest number claimed across all refs was `V1_47` when this was written. A duplicate version fails the deploy, and the repository root already carries hand-repair scripts from a previous occurrence. → Mitigation: take the next number after the highest on main (`V1_45` once main reached `V1_44` and the other claims had gone), re-derive the ceiling across all refs immediately before writing the file, and flag it in the pull request.
- **[Risk] Stale compiled migrations.** `api/target/classes` holds `V1_41`/`V1_42` from another branch, so the first test run after a branch switch applies them. → Mitigation: `mvn clean` before the first integration test run.
- **[Trade-off] The preview is time-of-check stale.** Another user can attach a product between preview and commit. → Mitigation: the commit recomputes the plan and re-validates from scratch, so the preview is advisory only; optimistic locking turns an intervening edit into a 409.
- **[Trade-off] Attachment files are deleted inside the transaction.** A rollback restores the rows but not the bytes. → Mitigation: none here; the hazard already exists in `deleteTicket` and the merge only widens the window. Moving the sweep to an `afterCommit` hook is a separate change.
- **[Trade-off] The discarded ticket's history becomes unreachable.** `TicketHistoryService` resolves the ticket from the live table, so its timeline 404s even though every `_aud` row survives. → Mitigation: accepted for this change; surfacing merged-away tickets needs its own design.
- **[Risk] Rendering additional field titles changes.** Extracting the field card fixes it to render `displayName` rather than `description`, which alters the existing ticket view. → Mitigation: the change is correct per the type's own contract and matches two other call sites; call it out explicitly in the pull request so it is not read as a regression.

## Migration Plan

1. Deploy the Flyway migration adding `merged_from_ticket_number` to `comment` and `comment_aud`. The column is nullable with no backfill, so it is backward compatible and needs no downtime.
2. Deploy the backend. The new endpoints are additive; no existing endpoint changes shape beyond `CommentDto` gaining an optional field, which older clients ignore.
3. Deploy the frontend.

Rollback: the frontend and backend can be rolled back independently. The column can be left in place — it is nullable and unread by the previous version. Comments already tagged keep their origin if the feature is re-enabled later.

## Open Questions

- Should a merged-away ticket number remain resolvable, so following an old "Merged from AMT-000000" reference leads somewhere? (Recommend: not in this change; it needs a tombstone table or an audit-backed lookup.)
- Should the retained ticket be labelled automatically after a merge, reusing the existing `Duplicate` label convention in `TicketUtils`? (Recommend: no, the label marks the duplicate itself, which no longer exists.)
