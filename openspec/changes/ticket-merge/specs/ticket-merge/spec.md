## ADDED Requirements

### Requirement: Exactly two tickets can be merged at a time
The system SHALL allow a merge to be initiated only when exactly two distinct tickets are selected, and SHALL prevent a third ticket from being added to that selection.

#### Scenario: Merge action is unavailable below two selections
- **WHEN** a user has selected fewer than two tickets in merge mode
- **THEN** the system SHALL disable the action that opens the merge preview

#### Scenario: A third selection is prevented
- **WHEN** a user has two tickets selected in merge mode and attempts to select a third
- **THEN** the system SHALL refuse the selection and leave the existing two selected

#### Scenario: A ticket cannot be merged into itself
- **WHEN** a merge is requested with the same ticket as both the retained and the discarded ticket
- **THEN** the system SHALL reject the request with a 400 status and a message stating that a ticket cannot be merged into itself

### Requirement: The newer ticket is discarded by default and the direction can be overridden
The system SHALL default to retaining the older of the two tickets and discarding the newer one, and SHALL allow the user to choose which ticket is retained before confirming.

#### Scenario: Default direction favours the older ticket
- **WHEN** a user opens the merge preview for two tickets
- **THEN** the system SHALL pre-select the ticket with the earlier creation date as the retained ticket

#### Scenario: User overrides the direction
- **WHEN** a user selects the newer ticket as the ticket to retain
- **THEN** the system SHALL treat the older ticket as the discarded ticket for the remainder of the merge

### Requirement: All comments transfer and carry their origin
The system SHALL move every comment from the discarded ticket to the retained ticket, and SHALL record on each moved comment the ticket number it came from. The origin SHALL be stored separately from the comment text so that editing the comment cannot remove it.

#### Scenario: Comments move with an origin tag
- **WHEN** a merge completes and the discarded ticket had comments
- **THEN** the system SHALL attach every one of those comments to the retained ticket with the discarded ticket's number recorded as its origin

#### Scenario: The retained ticket's own comments are untagged
- **WHEN** a merge completes
- **THEN** the system SHALL leave the origin of the retained ticket's pre-existing comments unset

#### Scenario: A client cannot set the origin
- **WHEN** a client creates or updates a comment through the comment API supplying an origin value
- **THEN** the system SHALL ignore it and persist the comment with the origin unchanged

### Requirement: The discarded description becomes a tagged comment
The system SHALL add the discarded ticket's description to the retained ticket as a new comment tagged with the discarded ticket's number, and SHALL leave the retained ticket's own description unchanged.

#### Scenario: Description is carried across as a comment
- **WHEN** a merge completes and the discarded ticket had a non-empty description
- **THEN** the system SHALL create one comment on the retained ticket containing that description, tagged with the discarded ticket's number

#### Scenario: An empty description creates no comment
- **WHEN** a merge completes and the discarded ticket's description is absent, blank, or contains only empty rich-text markup
- **THEN** the system SHALL NOT create a comment for it

### Requirement: Attachments transfer unless the user opts out
The system SHALL transfer the discarded ticket's attachments to the retained ticket by default, and SHALL allow the user to discard them instead. Transferring an attachment SHALL NOT move or delete its stored file.

#### Scenario: Attachments transfer by default
- **WHEN** a merge is confirmed without changing the attachment option
- **THEN** the system SHALL attach every attachment of the discarded ticket to the retained ticket

#### Scenario: Attachment files survive a transfer
- **WHEN** an attachment is transferred to the retained ticket
- **THEN** the system SHALL leave its stored file in place and downloadable

#### Scenario: User discards attachments
- **WHEN** a user chooses to discard the attachments and confirms the merge
- **THEN** the system SHALL delete them with the discarded ticket, and SHALL retain any file still referenced by another ticket

### Requirement: Requester and request date history is preserved
The system SHALL add the discarded ticket's external requestors and their request dates to the retained ticket without overwriting the retained ticket's own, and SHALL NOT tag them with an origin.

#### Scenario: A requestor only on the discarded ticket is added
- **WHEN** a merge completes and the discarded ticket had an external requestor the retained ticket did not
- **THEN** the system SHALL add that requestor to the retained ticket with its request date

#### Scenario: A shared requestor keeps the earliest known request date
- **WHEN** both tickets record the same external requestor with different request dates
- **THEN** the system SHALL keep the earlier of the two dates on the retained ticket's existing association

#### Scenario: An unknown date does not displace a known one
- **WHEN** both tickets record the same external requestor and only one of them has a request date
- **THEN** the system SHALL keep the known date

### Requirement: Additional field values transfer, and conflicts are resolved by the user
The system SHALL carry an additional field value across when only one ticket holds a value for that field type, SHALL require the user to choose a side when both tickets hold differing values for the same type, and SHALL never leave the retained ticket holding two values of one type.

#### Scenario: A value held by only one ticket carries across
- **WHEN** a merge completes and only the discarded ticket held a value for a field type
- **THEN** the system SHALL add that value to the retained ticket

#### Scenario: Matching values need no decision
- **WHEN** both tickets hold the same value for a field type
- **THEN** the system SHALL keep the retained ticket's value and SHALL NOT ask the user to choose

#### Scenario: A conflict without a choice is rejected
- **WHEN** a merge is requested and both tickets hold differing values for a field type with no choice supplied for it
- **THEN** the system SHALL reject the request with a 409 status naming the field and both values

#### Scenario: Choosing the discarded value replaces the retained one
- **WHEN** a user chooses the discarded ticket's value for a conflicting field type
- **THEN** the system SHALL leave the retained ticket holding that value and no other value of the same type

#### Scenario: A value shared with other tickets is not rewritten
- **WHEN** a conflicting field type holds values shared with other tickets
- **THEN** the system SHALL relink the retained ticket to the chosen value without altering the value itself or the other tickets referencing it

#### Scenario: A ticket already holding two values of one type is refused
- **WHEN** a merge is requested and either ticket already holds more than one value for a single field type
- **THEN** the system SHALL reject the request with a 409 status naming the ticket and the field

### Requirement: Labels are combined
The system SHALL add the discarded ticket's labels to the retained ticket without duplicating labels already present.

#### Scenario: Labels are unioned
- **WHEN** a merge completes
- **THEN** the retained ticket SHALL carry every label either ticket held, with no label appearing twice

### Requirement: The retained ticket keeps its own core fields
The system SHALL leave the retained ticket's title, description, state, priority, schedule, release, assignee and due date unchanged by a merge.

#### Scenario: Core fields survive the merge
- **WHEN** a merge completes
- **THEN** the retained ticket SHALL hold the same title, description, state, priority, schedule, release, assignee and due date as before

### Requirement: Authoring work blocks the merge
The system SHALL refuse to discard a ticket that has products, bulk product actions or a task association, and SHALL name what is in the way.

#### Scenario: Products block the discard
- **WHEN** a merge is requested and the discarded ticket has products
- **THEN** the system SHALL reject the request with a 409 status naming those products

#### Scenario: A task association blocks the discard
- **WHEN** a merge is requested and the discarded ticket has a task association
- **THEN** the system SHALL reject the request with a 409 status naming that task

#### Scenario: The block applies only to the discarded side
- **WHEN** a merge is requested and only the retained ticket has products
- **THEN** the system SHALL allow the merge to proceed

### Requirement: A closed ticket may be discarded but not retained
The system SHALL allow a closed ticket to be the discarded side of a merge, and SHALL refuse to make a closed ticket the retained side.

#### Scenario: Merging into a closed ticket is refused
- **WHEN** a merge is requested with a closed ticket as the retained ticket
- **THEN** the system SHALL reject the request and state that a closed ticket cannot be the retained ticket

#### Scenario: Discarding a closed duplicate is allowed
- **WHEN** a merge is requested with a closed ticket as the discarded ticket and an open ticket as the retained ticket
- **THEN** the system SHALL allow the merge to proceed

### Requirement: A preview shows what will transfer before anything changes
The system SHALL provide a preview of a proposed merge that reports what would transfer and what would block it, and SHALL make no change to either ticket when producing it.

#### Scenario: Preview reports the transfer
- **WHEN** a user requests a preview for two tickets
- **THEN** the system SHALL report the comments, description, attachments, requestors, labels and field values that would transfer, and any unresolved field conflicts

#### Scenario: Preview reports blockers without failing
- **WHEN** a user requests a preview for a merge that is blocked
- **THEN** the system SHALL return the preview successfully with the blocking reasons included

#### Scenario: Preview changes nothing
- **WHEN** a user requests a preview and does not confirm the merge
- **THEN** both tickets SHALL remain exactly as they were

#### Scenario: Cancelling changes nothing
- **WHEN** a user cancels at the confirmation step
- **THEN** the system SHALL leave both tickets unaltered and SHALL NOT delete either of them

### Requirement: A confirmed merge is atomic and deletes the discarded ticket
The system SHALL apply every part of a confirmed merge or none of it, and SHALL delete the discarded ticket once the merge succeeds.

#### Scenario: The discarded ticket is deleted
- **WHEN** a merge completes successfully
- **THEN** the system SHALL delete the discarded ticket so that it can no longer be retrieved

#### Scenario: A blocked merge changes nothing
- **WHEN** a merge is rejected for any reason
- **THEN** the system SHALL leave both tickets exactly as they were, including the discarded ticket

#### Scenario: A concurrent edit aborts the merge
- **WHEN** either ticket is modified by someone else while the merge is being applied
- **THEN** the system SHALL abort the whole merge and report that the tickets changed

### Requirement: Ticket associations survive the merge without self-reference or duplication
The system SHALL move the discarded ticket's associations with other tickets onto the retained ticket, SHALL remove any association between the two merging tickets, and SHALL NOT leave duplicate associations.

#### Scenario: Associations with third tickets move across
- **WHEN** a merge completes and the discarded ticket was associated with another ticket
- **THEN** the retained ticket SHALL hold that association

#### Scenario: An association between the merging tickets is removed
- **WHEN** the two tickets being merged were associated with each other
- **THEN** the system SHALL remove that association rather than leaving the retained ticket associated with itself

#### Scenario: A shared association is not duplicated
- **WHEN** both tickets were associated with the same third ticket
- **THEN** the retained ticket SHALL hold exactly one association with that ticket

### Requirement: Registry payloads carry across where they do not collide
The system SHALL copy the discarded ticket's JSON fields to the retained ticket where their names do not collide, and SHALL keep the retained ticket's value on a collision.

#### Scenario: A payload the retained ticket lacks is copied
- **WHEN** a merge completes and the discarded ticket held a JSON field the retained ticket did not
- **THEN** the retained ticket SHALL hold that field with the same value

#### Scenario: A colliding payload is reported and dropped
- **WHEN** both tickets hold a JSON field of the same name
- **THEN** the system SHALL keep the retained ticket's value and SHALL report the dropped field in the preview

### Requirement: A merged comment shows where it came from
The system SHALL display the origin of a transferred comment wherever that comment is shown, and SHALL record the transfer in the retained ticket's history.

#### Scenario: Origin is visible on the comment
- **WHEN** a user views a comment that arrived through a merge
- **THEN** the system SHALL show the ticket number it was merged from

#### Scenario: The merge appears in the ticket history
- **WHEN** a user views the retained ticket's history after a merge
- **THEN** the system SHALL show the transferred comments as having been merged from the discarded ticket
