/*
 * Copyright 2024 Australian Digital Health Agency ABN 84 425 496 912.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package au.gov.digitalhealth.tickets.service;

import au.gov.digitalhealth.lingo.exception.ErrorMessages;
import au.gov.digitalhealth.lingo.exception.LingoProblem;
import au.gov.digitalhealth.lingo.exception.ResourceNotFoundProblem;
import au.gov.digitalhealth.lingo.exception.TicketMergeBlockedProblem;
import au.gov.digitalhealth.lingo.exception.TicketStateClosedProblem;
import au.gov.digitalhealth.tickets.AdditionalFieldConflictDto;
import au.gov.digitalhealth.tickets.AdditionalFieldMergeChoice;
import au.gov.digitalhealth.tickets.MergeAssociationDto;
import au.gov.digitalhealth.tickets.MergeBlockerDto;
import au.gov.digitalhealth.tickets.MergeBlockerType;
import au.gov.digitalhealth.tickets.MergeSide;
import au.gov.digitalhealth.tickets.TicketDtoExtended;
import au.gov.digitalhealth.tickets.TicketMergePreviewDto;
import au.gov.digitalhealth.tickets.TicketMergeRequest;
import au.gov.digitalhealth.tickets.helper.TicketUtils;
import au.gov.digitalhealth.tickets.models.AdditionalFieldValue;
import au.gov.digitalhealth.tickets.models.Attachment;
import au.gov.digitalhealth.tickets.models.Comment;
import au.gov.digitalhealth.tickets.models.JsonField;
import au.gov.digitalhealth.tickets.models.Label;
import au.gov.digitalhealth.tickets.models.Ticket;
import au.gov.digitalhealth.tickets.models.TicketAssociation;
import au.gov.digitalhealth.tickets.models.TicketExternalRequestor;
import au.gov.digitalhealth.tickets.models.mappers.AdditionalFieldValueMapper;
import au.gov.digitalhealth.tickets.models.mappers.LabelMapper;
import au.gov.digitalhealth.tickets.models.mappers.TicketExternalRequestorMapper;
import au.gov.digitalhealth.tickets.models.mappers.TicketMapper;
import au.gov.digitalhealth.tickets.repository.BulkProductActionRepository;
import au.gov.digitalhealth.tickets.repository.CommentRepository;
import au.gov.digitalhealth.tickets.repository.ProductRepository;
import au.gov.digitalhealth.tickets.repository.TicketAssociationRepository;
import au.gov.digitalhealth.tickets.repository.TicketRepository;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Merges one ticket into another, transferring the discarded ticket's content to the retained
 * ticket and then deleting it.
 *
 * <p>The order of operations here is not arbitrary. Ticket's child collections fall into two groups
 * that need opposite treatment, and swapping them silently destroys data:
 *
 * <ul>
 *   <li><b>Cascade REMOVE without orphanRemoval</b> - comments, attachments and both association
 *       collections. Re-pointing a child's ticket is not enough: while it remains in the discarded
 *       ticket's in-memory collection, deleting that ticket cascades REMOVE and deletes the child
 *       that was just moved. These are re-pointed and then removed from the discarded collection,
 *       which is safe precisely because there is no orphanRemoval to turn the removal into a
 *       delete.
 *   <li><b>Cascade ALL with orphanRemoval</b> - external requestor associations and JSON fields.
 *       Here removal from the collection schedules a delete whatever the FK says, and both tables
 *       carry a unique constraint scoped by ticket, so a re-pointed row collides with its
 *       counterpart at flush. These are never moved; equivalent new rows are created on the
 *       retained ticket and the originals die with the discarded ticket. See {@code
 *       TicketServiceImpl#reconcileExternalRequestors} for the same trap in the update path.
 * </ul>
 *
 * <p>A third trap sits between them: {@code Ticket.comments} cascades REMOVE but not PERSIST, so
 * the comment built from the discarded description must be saved explicitly.
 */
@Service
public class TicketMergeService {

  /**
   * Matches a rich-text document that renders as nothing. The comment editor emits {@code <p></p>}
   * for an empty document, so a plain null check would leave a junk comment on most merges.
   */
  private static final String EMPTY_RICH_TEXT_REGEX =
      "(?i)^(?:\\s|&nbsp;|<p>|</p>|<br\\s*/?>|<div>|</div>)*$";

  private final TicketRepository ticketRepository;
  private final CommentRepository commentRepository;
  private final TicketAssociationRepository ticketAssociationRepository;
  private final ProductRepository productRepository;
  private final BulkProductActionRepository bulkProductActionRepository;
  private final TicketServiceImpl ticketService;
  private final TicketMapper ticketMapper;
  private final LabelMapper labelMapper;
  private final AdditionalFieldValueMapper additionalFieldValueMapper;
  private final TicketExternalRequestorMapper ticketExternalRequestorMapper;

  public TicketMergeService(
      TicketRepository ticketRepository,
      CommentRepository commentRepository,
      TicketAssociationRepository ticketAssociationRepository,
      ProductRepository productRepository,
      BulkProductActionRepository bulkProductActionRepository,
      TicketServiceImpl ticketService,
      TicketMapper ticketMapper,
      LabelMapper labelMapper,
      AdditionalFieldValueMapper additionalFieldValueMapper,
      TicketExternalRequestorMapper ticketExternalRequestorMapper) {
    this.ticketRepository = ticketRepository;
    this.commentRepository = commentRepository;
    this.ticketAssociationRepository = ticketAssociationRepository;
    this.productRepository = productRepository;
    this.bulkProductActionRepository = bulkProductActionRepository;
    this.ticketService = ticketService;
    this.ticketMapper = ticketMapper;
    this.labelMapper = labelMapper;
    this.additionalFieldValueMapper = additionalFieldValueMapper;
    this.ticketExternalRequestorMapper = ticketExternalRequestorMapper;
  }

  /**
   * Reports what a merge would do without changing anything.
   *
   * <p>Returns successfully even when the merge is blocked - the blockers are in the response. The
   * dialog needs to explain why the action is unavailable, which it cannot do from an error alone.
   */
  @Transactional(readOnly = true)
  public TicketMergePreviewDto preview(
      Long retainedTicketId, Long discardedTicketId, boolean transferAttachments) {

    validateIds(retainedTicketId, discardedTicketId);
    Ticket retained = loadTicket(retainedTicketId);
    Ticket discarded = loadTicket(discardedTicketId);

    MergePlan plan = computePlan(retained, discarded, List.of(), false);

    return new TicketMergePreviewDto(
        ticketMapper.toMinimalDto(retained),
        ticketMapper.toMinimalDto(discarded),
        plan.blockers.isEmpty(),
        plan.blockers,
        plan.conflicts,
        plan.commentsToTransfer.size(),
        plan.descriptionToComment,
        transferAttachments ? plan.attachmentsToTransfer.size() : 0,
        transferAttachments ? 0 : plan.attachmentsToTransfer.size(),
        plan.externalRequestorsToAdd.stream().map(ticketExternalRequestorMapper::toDto).toList(),
        plan.externalRequestorDatesToAdvance.stream()
            .map(ticketExternalRequestorMapper::toDto)
            .toList(),
        plan.labelsToAdd.stream().map(labelMapper::toDto).toList(),
        plan.additionalFieldValuesToAdd.stream().map(additionalFieldValueMapper::toDto).toList(),
        plan.jsonFieldNamesToCopy,
        plan.jsonFieldNamesDropped,
        plan.associationsToRepoint,
        plan.associationsToDrop);
  }

  /**
   * Applies a merge and deletes the discarded ticket.
   *
   * <p>One transaction covers the whole thing, so Envers records it as a single revision stamped
   * with the merging user, and the {@code @Version} columns on both tickets are checked once at
   * commit. Locking is optimistic only: taking row locks on two tickets deadlocks the moment two
   * users merge in opposite directions, and the loser of an optimistic race gets a clean 409.
   */
  @Transactional
  public TicketDtoExtended merge(TicketMergeRequest request) {

    validateIds(request.retainedTicketId(), request.discardedTicketId());

    Ticket retained = loadTicket(request.retainedTicketId());
    Ticket discarded = loadTicket(request.discardedTicketId());
    boolean transferAttachments = request.shouldTransferAttachments();

    MergePlan plan = computePlan(retained, discarded, request.additionalFieldChoices(), true);

    if (!plan.blockers.isEmpty()) {
      throw toProblem(plan.blockers);
    }

    try {
      applyPlan(retained, discarded, plan, transferAttachments);

      // Force every child-moving UPDATE out to the database while the discarded ticket row still
      // exists, so the foreign keys hold at every instant. Without this nothing has necessarily
      // been written when the delete below is queued, and correctness rests on Hibernate's implicit
      // action ordering.
      ticketRepository.save(retained);
      ticketRepository.flush();

      // Reuses the ordinary delete so the reference-counted attachment file sweep is not
      // duplicated. It joins this transaction, and by now the collections it cascades over hold
      // only what the merge deliberately left behind.
      ticketService.deleteTicket(discarded.getId());

      return ticketMapper.toExtendedDto(retained);
    } catch (ObjectOptimisticLockingFailureException e) {
      throw new LingoProblem(
          "ticket-merge",
          "Merge conflict",
          HttpStatus.CONFLICT,
          ErrorMessages.MERGE_CONCURRENT_MODIFICATION,
          e);
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Planning - no mutation happens below this line until applyPlan
  // ---------------------------------------------------------------------------------------------

  /**
   * Works out everything the merge would do. Shared by the preview and the commit so the two cannot
   * describe different outcomes.
   *
   * @param validateChoices whether an unresolved or spurious field choice is an error. The preview
   *     reports conflicts rather than failing on them; the commit insists every one is answered.
   */
  private MergePlan computePlan(
      Ticket retained,
      Ticket discarded,
      List<AdditionalFieldMergeChoice> choices,
      boolean validateChoices) {

    MergePlan plan = new MergePlan();

    if (TicketUtils.isTicketClosed(retained)) {
      // Discarding a closed duplicate into an open ticket is the common case and is allowed;
      // merging *into* a closed ticket would reopen signed-off work, so only this direction blocks.
      // Recorded as a blocker rather than thrown, so the preview can explain it like any other.
      plan.blockers.add(
          new MergeBlockerDto(
              MergeBlockerType.RETAINED_TICKET_CLOSED,
              String.format(ErrorMessages.MERGE_RETAINED_TICKET_CLOSED, retained.getTicketNumber()),
              List.of(retained.getTicketNumber())));
    }

    addAuthoringWorkBlockers(discarded, plan);

    // Built by folding rather than Collectors.toMap: nothing in the schema stops a ticket holding
    // two values of one type, and toMap's duplicate-key IllegalStateException would surface as an
    // opaque 500 instead of a message naming the ticket and the field.
    Map<Long, AdditionalFieldValue> retainedByType = fieldValuesByType(retained, plan);
    Map<Long, AdditionalFieldValue> discardedByType = fieldValuesByType(discarded, plan);

    // A duplicate field type means the maps above are missing a value, so anything planned from
    // them would be wrong. Every other blocker still leaves the plan worth computing: a blocked
    // preview should say what *would* transfer, not report an empty merge alongside the reason.
    boolean fieldDataUnreliable =
        plan.blockers.stream()
            .anyMatch(b -> b.type() == MergeBlockerType.DUPLICATE_ADDITIONAL_FIELD_TYPE);
    if (fieldDataUnreliable) {
      return plan;
    }

    // Conflicts are still collected for the preview when the merge is blocked, but not enforced:
    // an unresolved conflict thrown here would mask the blocker, which is the more fundamental
    // problem and the one the user has to deal with first.
    planAdditionalFields(
        retainedByType, discardedByType, choices, validateChoices && plan.blockers.isEmpty(), plan);
    planLabels(retained, discarded, plan);
    planExternalRequestors(retained, discarded, plan);
    planJsonFields(retained, discarded, plan);
    planAssociations(retained, discarded, plan);

    plan.commentsToTransfer.addAll(discarded.getComments());
    plan.descriptionToComment = describableDescription(discarded);
    // Collected whichever way the flag points: when attachments are not transferring the preview
    // still needs the count, to say how many would be destroyed instead.
    plan.attachmentsToTransfer.addAll(discarded.getAttachments());

    return plan;
  }

  /**
   * Products, bulk product actions and a task association represent authoring work that a merge
   * would silently delete, so they refuse the merge rather than transferring. The check is
   * deliberately one-directional - the same data on the retained ticket is fine, which is what
   * makes the direction override a useful remedy.
   *
   * <p>Queried through the repositories rather than the lazy collections, which are {@code
   * JsonIgnore}d and never otherwise initialised on this path.
   */
  private void addAuthoringWorkBlockers(Ticket discarded, MergePlan plan) {

    List<String> productNames =
        productRepository.findByTicketId(discarded.getId()).stream()
            .map(p -> p.getName() == null ? String.valueOf(p.getId()) : p.getName())
            .toList();
    if (!productNames.isEmpty()) {
      plan.blockers.add(
          new MergeBlockerDto(
              MergeBlockerType.PRODUCTS,
              String.format(
                  ErrorMessages.MERGE_BLOCKED_BY_PRODUCTS,
                  discarded.getTicketNumber(),
                  productNames.size(),
                  String.join(", ", productNames)),
              productNames));
    }

    List<String> bulkActionNames =
        bulkProductActionRepository.findByTicketId(discarded.getId()).stream()
            .map(a -> a.getName() == null ? String.valueOf(a.getId()) : a.getName())
            .toList();
    if (!bulkActionNames.isEmpty()) {
      plan.blockers.add(
          new MergeBlockerDto(
              MergeBlockerType.BULK_PRODUCT_ACTIONS,
              String.format(
                  ErrorMessages.MERGE_BLOCKED_BY_BULK_PRODUCT_ACTIONS,
                  discarded.getTicketNumber(),
                  bulkActionNames.size(),
                  String.join(", ", bulkActionNames)),
              bulkActionNames));
    }

    if (discarded.getTaskAssociation() != null) {
      String taskId = discarded.getTaskAssociation().getTaskId();
      plan.blockers.add(
          new MergeBlockerDto(
              MergeBlockerType.TASK_ASSOCIATION,
              String.format(
                  ErrorMessages.MERGE_BLOCKED_BY_TASK_ASSOCIATION,
                  discarded.getTicketNumber(),
                  taskId),
              List.of(taskId == null ? "" : taskId)));
    }
  }

  /**
   * Indexes a ticket's additional field values by type, refusing a ticket that holds two of one.
   */
  private Map<Long, AdditionalFieldValue> fieldValuesByType(Ticket ticket, MergePlan plan) {

    Map<Long, AdditionalFieldValue> byType = new LinkedHashMap<>();
    for (AdditionalFieldValue value : ticket.getAdditionalFieldValues()) {
      Long typeId = value.getAdditionalFieldType().getId();
      AdditionalFieldValue existing = byType.putIfAbsent(typeId, value);
      if (existing != null) {
        String fieldName = value.getAdditionalFieldType().getDisplayName();
        plan.blockers.add(
            new MergeBlockerDto(
                MergeBlockerType.DUPLICATE_ADDITIONAL_FIELD_TYPE,
                String.format(
                    ErrorMessages.MERGE_DUPLICATE_ADDITIONAL_FIELD_TYPE,
                    ticket.getTicketNumber(),
                    fieldName),
                List.of(fieldName)));
      }
    }
    return byType;
  }

  private void planAdditionalFields(
      Map<Long, AdditionalFieldValue> retainedByType,
      Map<Long, AdditionalFieldValue> discardedByType,
      List<AdditionalFieldMergeChoice> choices,
      boolean validateChoices,
      MergePlan plan) {

    Map<Long, MergeSide> choiceByType = new HashMap<>();
    for (AdditionalFieldMergeChoice choice : choices) {
      if (choiceByType.put(choice.additionalFieldTypeId(), choice.keep()) != null) {
        throw badRequest(
            String.format(ErrorMessages.MERGE_CHOICE_DUPLICATED, choice.additionalFieldTypeId()));
      }
    }

    discardedByType.forEach(
        (typeId, discardedValue) ->
            planAdditionalField(
                typeId,
                retainedByType.get(typeId),
                discardedValue,
                choiceByType,
                validateChoices,
                plan));

    // Anything left was a choice for a type that is not actually in conflict. Rejecting it rather
    // than ignoring it keeps the client honest about what it thinks the conflicts are.
    if (validateChoices && !choiceByType.isEmpty()) {
      throw badRequest(
          String.format(
              ErrorMessages.MERGE_CHOICE_NOT_IN_CONFLICT, choiceByType.keySet().iterator().next()));
    }
  }

  /**
   * Plans one additional field type held by the discarded ticket. A resolved conflict removes its
   * entry from {@code choiceByType}, so the caller can reject any choice left over.
   */
  private void planAdditionalField(
      Long typeId,
      AdditionalFieldValue retainedValue,
      AdditionalFieldValue discardedValue,
      Map<Long, MergeSide> choiceByType,
      boolean validateChoices,
      MergePlan plan) {

    if (retainedValue == null) {
      plan.additionalFieldValuesToAdd.add(discardedValue);
      return;
    }
    if (Objects.equals(retainedValue.getValueOf(), discardedValue.getValueOf())) {
      return;
    }

    plan.conflicts.add(
        new AdditionalFieldConflictDto(
            typeId,
            discardedValue.getAdditionalFieldType().getName(),
            discardedValue.getAdditionalFieldType().getDisplayName(),
            retainedValue.getValueOf(),
            discardedValue.getValueOf()));

    MergeSide keep = choiceByType.remove(typeId);
    if (keep == null) {
      if (validateChoices) {
        throw new LingoProblem(
            "ticket-merge",
            "Unresolved merge conflict",
            HttpStatus.CONFLICT,
            String.format(
                ErrorMessages.MERGE_CONFLICT_UNRESOLVED,
                discardedValue.getAdditionalFieldType().getDisplayName(),
                retainedValue.getValueOf(),
                discardedValue.getValueOf()));
      }
      return;
    }
    if (keep == MergeSide.DISCARDED) {
      plan.additionalFieldValuesToRemove.add(retainedValue);
      plan.additionalFieldValuesToAdd.add(discardedValue);
    }
  }

  private void planLabels(Ticket retained, Ticket discarded, MergePlan plan) {
    Set<Long> retainedLabelIds = new HashSet<>();
    retained.getLabels().forEach(l -> retainedLabelIds.add(l.getId()));
    for (Label label : discarded.getLabels()) {
      if (!retainedLabelIds.contains(label.getId())) {
        plan.labelsToAdd.add(label);
      }
    }
  }

  /**
   * Requestor and request date history is additive: the discarded ticket's requestors join the
   * retained ticket's rather than replacing them.
   *
   * <p>Where both tickets name the same requestor, the earlier request date wins, because the
   * earliest known request is the one that matters. A null date never displaces a known one - null
   * means "unrecorded", not "earliest", and treating it as earliest would blank a real date.
   */
  private void planExternalRequestors(Ticket retained, Ticket discarded, MergePlan plan) {

    Map<Long, TicketExternalRequestor> retainedByRequestor = new HashMap<>();
    for (TicketExternalRequestor association : retained.getTicketExternalRequestors()) {
      retainedByRequestor.put(association.getExternalRequestor().getId(), association);
    }

    for (TicketExternalRequestor incoming : discarded.getTicketExternalRequestors()) {
      TicketExternalRequestor existing =
          retainedByRequestor.get(incoming.getExternalRequestor().getId());

      if (existing == null) {
        plan.externalRequestorsToAdd.add(incoming);
      } else if (isEarlier(incoming.getDateRequested(), existing.getDateRequested())) {
        plan.externalRequestorDatesToAdvance.add(incoming);
      }
    }
  }

  private boolean isEarlier(LocalDate candidate, LocalDate current) {
    if (candidate == null) {
      return false;
    }
    return current == null || candidate.isBefore(current);
  }

  /**
   * JSON fields carry registry payloads such as "Tga Entry", so nearly every externally-raised
   * duplicate has one and a name collision is the normal case. Blocking on them would make the
   * commonest merge impossible, so the retained ticket's value simply wins and the dropped name is
   * reported. The discarded copy remains in json_field_aud.
   */
  private void planJsonFields(Ticket retained, Ticket discarded, MergePlan plan) {

    Set<String> retainedNames = new HashSet<>();
    retained.getJsonFields().forEach(f -> retainedNames.add(f.getName()));

    for (JsonField field : discarded.getJsonFields()) {
      if (retainedNames.contains(field.getName())) {
        plan.jsonFieldNamesDropped.add(field.getName());
      } else {
        plan.jsonFieldsToCopy.add(field);
        plan.jsonFieldNamesToCopy.add(field.getName());
      }
    }
  }

  /**
   * Associations follow the discarded ticket onto the retained one, except where doing so would
   * produce nonsense: a link between the two merging tickets would become a ticket linked to
   * itself, and a link to a ticket the retained one already knows would render twice, since
   * ticket_association has no unique constraint to stop it.
   */
  private void planAssociations(Ticket retained, Ticket discarded, MergePlan plan) {

    // One query up front rather than per iteration: these are JPQL lookups, and calling one inside
    // the mutation loop would autoflush a half-applied merge.
    Set<Long> retainedNeighbourIds = new HashSet<>();
    for (TicketAssociation association :
        ticketAssociationRepository.findByAssociationSourceIdOrAssociationTargetId(
            retained.getId())) {
      retainedNeighbourIds.add(association.getAssociationSource().getId());
      retainedNeighbourIds.add(association.getAssociationTarget().getId());
    }
    retainedNeighbourIds.remove(retained.getId());

    for (TicketAssociation association :
        ticketAssociationRepository.findByAssociationSourceIdOrAssociationTargetId(
            discarded.getId())) {

      boolean discardedIsSource =
          Objects.equals(association.getAssociationSource().getId(), discarded.getId());
      Ticket other =
          discardedIsSource
              ? association.getAssociationTarget()
              : association.getAssociationSource();

      MergeAssociationDto dto =
          new MergeAssociationDto(
              association.getId(), other.getTicketNumber(), other.getTitle(), discardedIsSource);

      if (Objects.equals(other.getId(), retained.getId())
          || retainedNeighbourIds.contains(other.getId())) {
        plan.associationsToDelete.add(association);
        plan.associationsToDrop.add(dto);
      } else {
        plan.associationsToMove.add(association);
        plan.associationsToRepoint.add(dto);
        retainedNeighbourIds.add(other.getId());
      }
    }
  }

  /** The discarded description, or null when it holds nothing a reader would see. */
  private String describableDescription(Ticket discarded) {
    String description = discarded.getDescription();
    if (description == null || description.matches(EMPTY_RICH_TEXT_REGEX)) {
      return null;
    }
    return description;
  }

  // ---------------------------------------------------------------------------------------------
  // Application
  // ---------------------------------------------------------------------------------------------

  private void applyPlan(
      Ticket retained, Ticket discarded, MergePlan plan, boolean transferAttachments) {

    retained.getLabels().addAll(plan.labelsToAdd);

    // Link and unlink only - never setValueOf. Shared-value types (ARTGID) and LIST types point
    // many tickets at one value row, so mutating it in place rewrites the field on all of them.
    // Removing before adding also keeps the one-value-per-type invariant that patchTicket relies
    // on.
    plan.additionalFieldValuesToRemove.forEach(v -> retained.getAdditionalFieldValues().remove(v));
    retained.getAdditionalFieldValues().addAll(plan.additionalFieldValuesToAdd);

    applyExternalRequestors(retained, plan);
    applyJsonFields(retained, plan);
    applyAssociations(retained, discarded, plan);
    applyComments(retained, discarded, plan);
    applyAttachments(retained, discarded, plan, transferAttachments);
  }

  /**
   * New rows on the retained ticket, never re-pointed ones: the collection is cascade ALL with
   * orphanRemoval and the table is unique on (ticket_id, external_requestor_id), so moving a row
   * whose counterpart already exists fails at flush with no way to order the delete first.
   */
  private void applyExternalRequestors(Ticket retained, MergePlan plan) {

    for (TicketExternalRequestor incoming : plan.externalRequestorsToAdd) {
      retained
          .getTicketExternalRequestors()
          .add(
              TicketExternalRequestor.builder()
                  .ticket(retained)
                  .externalRequestor(incoming.getExternalRequestor())
                  .dateRequested(incoming.getDateRequested())
                  .build());
    }

    // An in-place date update on a row that already exists, so the unique constraint is untouched
    // and the row keeps its id, audit columns and Envers history.
    for (TicketExternalRequestor advancing : plan.externalRequestorDatesToAdvance) {
      retained.getTicketExternalRequestors().stream()
          .filter(
              a ->
                  Objects.equals(
                      a.getExternalRequestor().getId(), advancing.getExternalRequestor().getId()))
          .findFirst()
          .ifPresent(a -> a.setDateRequested(advancing.getDateRequested()));
    }
  }

  /**
   * Copied, not moved, for the same cascade and unique-constraint reasons as external requestors.
   */
  private void applyJsonFields(Ticket retained, MergePlan plan) {
    for (JsonField field : plan.jsonFieldsToCopy) {
      retained
          .getJsonFields()
          .add(
              JsonField.builder()
                  .ticket(retained)
                  .name(field.getName())
                  .value(field.getValue())
                  .build());
    }
  }

  private void applyAssociations(Ticket retained, Ticket discarded, MergePlan plan) {

    for (TicketAssociation association : plan.associationsToDelete) {
      discarded.getTicketSourceAssociations().remove(association);
      discarded.getTicketTargetAssociations().remove(association);
      retained.getTicketSourceAssociations().remove(association);
      retained.getTicketTargetAssociations().remove(association);
      ticketAssociationRepository.delete(association);
    }

    for (TicketAssociation association : plan.associationsToMove) {
      if (Objects.equals(association.getAssociationSource().getId(), discarded.getId())) {
        association.setAssociationSource(retained);
        discarded.getTicketSourceAssociations().remove(association);
        retained.getTicketSourceAssociations().add(association);
      } else {
        association.setAssociationTarget(retained);
        discarded.getTicketTargetAssociations().remove(association);
        retained.getTicketTargetAssociations().add(association);
      }
    }
  }

  private void applyComments(Ticket retained, Ticket discarded, MergePlan plan) {

    for (Comment comment : plan.commentsToTransfer) {
      comment.setTicket(retained);
      comment.setMergedFromTicketNumber(discarded.getTicketNumber());
      retained.getComments().add(comment);
    }
    // Emptied so the delete below cannot cascade REMOVE onto the comments just moved.
    discarded.getComments().clear();

    if (plan.descriptionToComment != null) {
      Comment descriptionComment =
          Comment.builder()
              .ticket(retained)
              .text(plan.descriptionToComment)
              .mergedFromTicketNumber(discarded.getTicketNumber())
              .build();
      // Saved explicitly: Ticket.comments cascades REMOVE but not PERSIST, so adding to the
      // collection alone would never write it.
      commentRepository.save(descriptionComment);
      retained.getComments().add(descriptionComment);
    }
  }

  private void applyAttachments(
      Ticket retained, Ticket discarded, MergePlan plan, boolean transferAttachments) {

    if (!transferAttachments) {
      // Left on the discarded ticket so the ordinary delete removes the rows and runs its
      // reference-counted file sweep.
      return;
    }

    for (Attachment attachment : plan.attachmentsToTransfer) {
      attachment.setTicket(retained);
      retained.getAttachments().add(attachment);
    }
    // Files are content-addressed by sha256 and shared between tickets, so nothing moves on disk -
    // and deleteAttachmentFiles must not run for a transferred attachment.
    discarded.getAttachments().clear();
  }

  // ---------------------------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------------------------

  private void validateIds(Long retainedTicketId, Long discardedTicketId) {
    if (retainedTicketId == null || discardedTicketId == null) {
      throw badRequest(ErrorMessages.MERGE_IDS_REQUIRED);
    }
    if (retainedTicketId.equals(discardedTicketId)) {
      throw badRequest(ErrorMessages.MERGE_INTO_SELF);
    }
  }

  private Ticket loadTicket(Long ticketId) {
    return ticketRepository
        .findById(ticketId)
        .orElseThrow(
            () ->
                new ResourceNotFoundProblem(
                    String.format(ErrorMessages.TICKET_ID_NOT_FOUND, ticketId)));
  }

  /**
   * A closed retained ticket keeps the 403 the rest of the ticket API uses for closed-state
   * refusals; everything else is a 409 carrying the structured blocker list.
   */
  private RuntimeException toProblem(List<MergeBlockerDto> blockers) {
    MergeBlockerDto first = blockers.get(0);
    if (blockers.size() == 1 && first.type() == MergeBlockerType.RETAINED_TICKET_CLOSED) {
      return new TicketStateClosedProblem(first.detail());
    }
    return new TicketMergeBlockedProblem(first.detail(), blockers);
  }

  private LingoProblem badRequest(String detail) {
    return new LingoProblem(
        "ticket-merge", "Invalid merge request", HttpStatus.BAD_REQUEST, detail);
  }

  /** Everything the merge intends to do, computed before anything is touched. */
  private static final class MergePlan {
    private final List<MergeBlockerDto> blockers = new ArrayList<>();
    private final List<AdditionalFieldConflictDto> conflicts = new ArrayList<>();
    private final List<AdditionalFieldValue> additionalFieldValuesToAdd = new ArrayList<>();
    private final List<AdditionalFieldValue> additionalFieldValuesToRemove = new ArrayList<>();
    private final List<Label> labelsToAdd = new ArrayList<>();
    private final List<TicketExternalRequestor> externalRequestorsToAdd = new ArrayList<>();
    private final List<TicketExternalRequestor> externalRequestorDatesToAdvance = new ArrayList<>();
    private final List<JsonField> jsonFieldsToCopy = new ArrayList<>();
    private final List<String> jsonFieldNamesToCopy = new ArrayList<>();
    private final List<String> jsonFieldNamesDropped = new ArrayList<>();
    private final List<TicketAssociation> associationsToMove = new ArrayList<>();
    private final List<TicketAssociation> associationsToDelete = new ArrayList<>();
    private final List<MergeAssociationDto> associationsToRepoint = new ArrayList<>();
    private final List<MergeAssociationDto> associationsToDrop = new ArrayList<>();
    private final List<Comment> commentsToTransfer = new ArrayList<>();
    private final List<Attachment> attachmentsToTransfer = new ArrayList<>();
    private String descriptionToComment;
  }
}
