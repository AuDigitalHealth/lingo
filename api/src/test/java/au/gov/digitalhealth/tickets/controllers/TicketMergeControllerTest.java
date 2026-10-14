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
package au.gov.digitalhealth.tickets.controllers;

import au.gov.digitalhealth.lingo.product.bulk.BrandPackSizeCreationDetails;
import au.gov.digitalhealth.lingo.product.details.MedicationProductDetails;
import au.gov.digitalhealth.lingo.product.details.PackType;
import au.gov.digitalhealth.lingo.product.details.PackageDetails;
import au.gov.digitalhealth.tickets.AdditionalFieldMergeChoice;
import au.gov.digitalhealth.tickets.CommentDto;
import au.gov.digitalhealth.tickets.MergeSide;
import au.gov.digitalhealth.tickets.TicketDto;
import au.gov.digitalhealth.tickets.TicketDtoExtended;
import au.gov.digitalhealth.tickets.TicketMergePreviewDto;
import au.gov.digitalhealth.tickets.TicketMergeRequest;
import au.gov.digitalhealth.tickets.TicketTestBaseLocal;
import au.gov.digitalhealth.tickets.models.AdditionalFieldType;
import au.gov.digitalhealth.tickets.models.AdditionalFieldValue;
import au.gov.digitalhealth.tickets.models.BulkProductAction;
import au.gov.digitalhealth.tickets.models.Comment;
import au.gov.digitalhealth.tickets.models.ExternalRequestor;
import au.gov.digitalhealth.tickets.models.JsonField;
import au.gov.digitalhealth.tickets.models.Label;
import au.gov.digitalhealth.tickets.models.Product;
import au.gov.digitalhealth.tickets.models.ProductAction;
import au.gov.digitalhealth.tickets.models.State;
import au.gov.digitalhealth.tickets.models.TaskAssociation;
import au.gov.digitalhealth.tickets.models.Ticket;
import au.gov.digitalhealth.tickets.models.TicketAssociation;
import au.gov.digitalhealth.tickets.models.TicketExternalRequestor;
import au.gov.digitalhealth.tickets.repository.AdditionalFieldTypeRepository;
import au.gov.digitalhealth.tickets.repository.AdditionalFieldValueRepository;
import au.gov.digitalhealth.tickets.repository.BulkProductActionRepository;
import au.gov.digitalhealth.tickets.repository.CommentRepository;
import au.gov.digitalhealth.tickets.repository.ExternalRequestorRepository;
import au.gov.digitalhealth.tickets.repository.LabelRepository;
import au.gov.digitalhealth.tickets.repository.ProductRepository;
import au.gov.digitalhealth.tickets.repository.StateRepository;
import au.gov.digitalhealth.tickets.repository.TaskAssociationRepository;
import au.gov.digitalhealth.tickets.repository.TicketAssociationRepository;
import au.gov.digitalhealth.tickets.repository.TicketRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.restassured.http.ContentType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * End to end coverage of ticket merging.
 *
 * <p>Runs against real Postgres through {@link TicketTestBaseLocal}, which is the point: every
 * interesting failure mode here is a Hibernate cascade, a unique constraint or a flush ordering
 * problem, none of which a mocked service test can reproduce.
 *
 * <p>Deliberately not {@code @Transactional}: the merge runs in the server's own transaction over
 * HTTP, so fixture rows must be committed before it can see them. Setup and lazy-collection reads
 * each run in a short committed transaction through {@link #inTransaction} instead.
 */
class TicketMergeControllerTest extends TicketTestBaseLocal {

  private static final String MERGE_URL = "/api/tickets/merge";
  private static final String PREVIEW_URL = "/api/tickets/merge/preview";

  @Autowired private TicketRepository ticketRepository;
  @Autowired private CommentRepository commentRepository;
  @Autowired private LabelRepository labelRepository;
  @Autowired private StateRepository stateRepository;
  @Autowired private ExternalRequestorRepository externalRequestorRepository;
  @Autowired private AdditionalFieldTypeRepository additionalFieldTypeRepository;
  @Autowired private AdditionalFieldValueRepository additionalFieldValueRepository;
  @Autowired private ProductRepository productRepository;
  @Autowired private BulkProductActionRepository bulkProductActionRepository;
  @Autowired private TaskAssociationRepository taskAssociationRepository;
  @Autowired private TicketAssociationRepository ticketAssociationRepository;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private PlatformTransactionManager transactionManager;

  // -------------------------------------------------------------------------------------------
  // Comments and description
  // -------------------------------------------------------------------------------------------

  @Test
  void mergeTransfersAllCommentsTaggedWithOrigin() {
    Ticket retained = createTicket("Retained");
    // No description, which the merge would otherwise turn into a third moved comment.
    Ticket discarded = createTicket("Discarded", null);
    addComment(retained, "kept comment");
    addComment(discarded, "moved one");
    addComment(discarded, "moved two");

    merge(retained, discarded);

    List<Comment> comments = commentRepository.findAll();
    Assertions.assertEquals(3, comments.size());
    comments.forEach(c -> Assertions.assertEquals(retained.getId(), c.getTicket().getId()));

    Assertions.assertEquals(
        2,
        comments.stream()
            .filter(c -> discarded.getTicketNumber().equals(c.getMergedFromTicketNumber()))
            .count());
    Assertions.assertEquals(
        1, comments.stream().filter(c -> c.getMergedFromTicketNumber() == null).count());
  }

  @Test
  void mergeTurnsDiscardedDescriptionIntoTaggedComment() {
    Ticket retained = createTicket("Retained", "the retained description");
    Ticket discarded = createTicket("Discarded", "the discarded description");

    merge(retained, discarded);

    Comment descriptionComment =
        commentRepository.findAll().stream()
            .filter(c -> "the discarded description".equals(c.getText()))
            .findFirst()
            .orElseThrow();
    Assertions.assertEquals(
        discarded.getTicketNumber(), descriptionComment.getMergedFromTicketNumber());

    Assertions.assertEquals(
        "the retained description",
        ticketRepository.findById(retained.getId()).orElseThrow().getDescription());
  }

  @Test
  void mergeWithEmptyRichTextDescriptionAddsNoComment() {
    // The comment editor emits <p></p> for an empty document, so a plain null check would leave a
    // junk comment on most merges.
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded", "<p></p>");

    merge(retained, discarded);

    Assertions.assertTrue(commentRepository.findAll().isEmpty());
  }

  @Test
  void mergeWithNullDescriptionAddsNoComment() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded", null);

    merge(retained, discarded);

    Assertions.assertTrue(commentRepository.findAll().isEmpty());
  }

  // -------------------------------------------------------------------------------------------
  // External requestors
  // -------------------------------------------------------------------------------------------

  @Test
  void mergeAddsExternalRequestorHeldOnlyByDiscardedTicket() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    addExternalRequestor(discarded, "TGA", LocalDate.of(2024, 3, 1));

    merge(retained, discarded);

    inTransaction(
        status -> {
          Set<TicketExternalRequestor> associations =
              ticketRepository
                  .findById(retained.getId())
                  .orElseThrow()
                  .getTicketExternalRequestors();
          Assertions.assertEquals(1, associations.size());
          TicketExternalRequestor moved = associations.iterator().next();
          Assertions.assertEquals("TGA", moved.getExternalRequestor().getName());
          Assertions.assertEquals(LocalDate.of(2024, 3, 1), moved.getDateRequested());
          return null;
        });
  }

  @Test
  void mergeKeepsEarlierRequestDateAndTheExistingAssociationRow() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    Long originalId = addExternalRequestor(retained, "TGA", LocalDate.of(2024, 6, 1));
    addExternalRequestor(discarded, "TGA", LocalDate.of(2024, 1, 15));

    merge(retained, discarded);

    inTransaction(
        status -> {
          Set<TicketExternalRequestor> associations =
              ticketRepository
                  .findById(retained.getId())
                  .orElseThrow()
                  .getTicketExternalRequestors();
          Assertions.assertEquals(1, associations.size());
          TicketExternalRequestor surviving = associations.iterator().next();
          Assertions.assertEquals(LocalDate.of(2024, 1, 15), surviving.getDateRequested());
          // Same row, updated in place - proves the merge did not clear and recreate, which would
          // have tripped uq_ticket_external_requestors and churned the Envers history.
          Assertions.assertEquals(originalId, surviving.getId());
          return null;
        });
  }

  @Test
  void mergeDoesNotLetAnUnknownDateDisplaceAKnownOne() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    addExternalRequestor(retained, "TGA", LocalDate.of(2024, 6, 1));
    addExternalRequestor(discarded, "TGA", null);

    merge(retained, discarded);

    LocalDate surviving =
        inTransaction(
            status ->
                ticketRepository
                    .findById(retained.getId())
                    .orElseThrow()
                    .getTicketExternalRequestors()
                    .iterator()
                    .next()
                    .getDateRequested());
    Assertions.assertEquals(LocalDate.of(2024, 6, 1), surviving);
  }

  // -------------------------------------------------------------------------------------------
  // Labels and additional fields
  // -------------------------------------------------------------------------------------------

  @Test
  void mergeUnionsLabelsWithoutDuplicating() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    addLabel(retained, "S8");
    addLabel(discarded, "S8");
    addLabel(discarded, "Duplicate");

    merge(retained, discarded);

    Set<Label> labels = ticketRepository.findById(retained.getId()).orElseThrow().getLabels();
    Assertions.assertEquals(2, labels.size());
  }

  @Test
  void mergeCarriesAcrossAFieldOnlyTheDiscardedTicketHolds() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    addFieldValue(discarded, "StartDate", "2024-02-02");

    merge(retained, discarded);

    List<String> values = fieldValuesOf(retained);
    Assertions.assertEquals(List.of("2024-02-02"), values);
  }

  @Test
  void mergeWithAConflictAndNoChoiceIsRejected() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    addFieldValue(retained, "StartDate", "2024-01-01");
    addFieldValue(discarded, "StartDate", "2024-09-09");

    withAuth()
        .contentType(ContentType.JSON)
        .body(mergeBody(retained, discarded, true, List.of()))
        .when()
        .post(getSnomioLocation() + MERGE_URL)
        .then()
        .statusCode(409);

    // Nothing moved, and the discarded ticket is still there.
    Assertions.assertTrue(ticketRepository.findById(discarded.getId()).isPresent());
  }

  @Test
  void mergeChoosingTheDiscardedValueLeavesExactlyOneValueOfThatType() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    addFieldValue(retained, "StartDate", "2024-01-01");
    addFieldValue(discarded, "StartDate", "2024-09-09");
    Long typeId = additionalFieldTypeRepository.findByName("StartDate").orElseThrow().getId();

    mergeWithChoices(
        retained, discarded, List.of(new AdditionalFieldMergeChoice(typeId, MergeSide.DISCARDED)));

    List<String> values = fieldValuesOf(retained);
    Assertions.assertEquals(List.of("2024-09-09"), values);
  }

  @Test
  void mergedTicketCanStillBePatched() {
    // The real assertion behind the one-value-per-type invariant: patchTicket collects field values
    // into a map keyed by type id, so a duplicate would make the merged ticket uneditable.
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    addFieldValue(retained, "StartDate", "2024-01-01");
    addFieldValue(discarded, "StartDate", "2024-09-09");
    Long typeId = additionalFieldTypeRepository.findByName("StartDate").orElseThrow().getId();

    mergeWithChoices(
        retained, discarded, List.of(new AdditionalFieldMergeChoice(typeId, MergeSide.DISCARDED)));

    withAuth()
        .contentType(ContentType.JSON)
        .body(Map.of("title", "renamed after merge"))
        .when()
        .patch(getSnomioLocation() + "/api/tickets/" + retained.getId())
        .then()
        .statusCode(200);
  }

  @Test
  void mergeDoesNotRewriteASharedFieldValueUsedByAnotherTicket() {
    // ARTGID is a shared-value type: one additional_field_value row serves many tickets, so the
    // merge must relink rather than call setValueOf.
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    Ticket bystander = createTicket("Bystander");
    addFieldValue(retained, "ARTGID", "111111");
    AdditionalFieldValue shared = addFieldValue(discarded, "ARTGID", "222222");
    linkFieldValue(bystander, shared);
    Long typeId = additionalFieldTypeRepository.findByName("ARTGID").orElseThrow().getId();

    mergeWithChoices(
        retained, discarded, List.of(new AdditionalFieldMergeChoice(typeId, MergeSide.DISCARDED)));

    Assertions.assertEquals(List.of("222222"), fieldValuesOf(bystander));
  }

  @Test
  void mergeRefusesATicketHoldingTwoValuesOfOneType() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    addFieldValue(discarded, "StartDate", "2024-01-01");
    addFieldValue(discarded, "StartDate", "2024-02-02");

    withAuth()
        .contentType(ContentType.JSON)
        .body(mergeBody(retained, discarded, true, List.of()))
        .when()
        .post(getSnomioLocation() + MERGE_URL)
        .then()
        .statusCode(409);
  }

  // -------------------------------------------------------------------------------------------
  // Blockers
  // -------------------------------------------------------------------------------------------

  @Test
  void mergeIsBlockedByProductsOnTheDiscardedTicket() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    addProduct(discarded, "Panadol 500mg tablet");

    String detail =
        withAuth()
            .contentType(ContentType.JSON)
            .body(mergeBody(retained, discarded, true, List.of()))
            .when()
            .post(getSnomioLocation() + MERGE_URL)
            .then()
            .statusCode(409)
            .extract()
            .path("detail");

    Assertions.assertTrue(detail.contains("Panadol 500mg tablet"), detail);
    Assertions.assertTrue(ticketRepository.findById(discarded.getId()).isPresent());
  }

  @Test
  void mergeIsBlockedByBulkProductActionsOnTheDiscardedTicket() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    bulkProductActionRepository.save(
        BulkProductAction.builder()
            .name("a bulk action")
            .ticket(discarded)
            .details(BrandPackSizeCreationDetails.builder().productId("123456789").build())
            .build());

    withAuth()
        .contentType(ContentType.JSON)
        .body(mergeBody(retained, discarded, true, List.of()))
        .when()
        .post(getSnomioLocation() + MERGE_URL)
        .then()
        .statusCode(409);
  }

  @Test
  void mergeIsBlockedByATaskAssociationOnTheDiscardedTicket() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    attachTaskAssociation(discarded, "AU-1234");

    String detail =
        withAuth()
            .contentType(ContentType.JSON)
            .body(mergeBody(retained, discarded, true, List.of()))
            .when()
            .post(getSnomioLocation() + MERGE_URL)
            .then()
            .statusCode(409)
            .extract()
            .path("detail");

    Assertions.assertTrue(detail.contains("AU-1234"), detail);
  }

  @Test
  void productsOnTheRetainedTicketDoNotBlockTheMerge() {
    // The block is one-directional, which is what makes flipping the direction a useful remedy.
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    addProduct(retained, "a product");

    merge(retained, discarded);

    Assertions.assertTrue(ticketRepository.findById(discarded.getId()).isEmpty());
  }

  @Test
  void mergeIntoAClosedTicketIsRefused() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    closeTicket(retained);

    withAuth()
        .contentType(ContentType.JSON)
        .body(mergeBody(retained, discarded, true, List.of()))
        .when()
        .post(getSnomioLocation() + MERGE_URL)
        .then()
        .statusCode(403);
  }

  @Test
  void aClosedTicketCanBeDiscarded() {
    // Duplicates are routinely closed as duplicates, so this is the feature's main use case.
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    closeTicket(discarded);

    merge(retained, discarded);

    Assertions.assertTrue(ticketRepository.findById(discarded.getId()).isEmpty());
  }

  // -------------------------------------------------------------------------------------------
  // Associations and JSON fields
  // -------------------------------------------------------------------------------------------

  @Test
  void mergeRemovesAnAssociationBetweenTheTwoTickets() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    associate(discarded, retained);

    merge(retained, discarded);

    // Re-pointing would have produced a ticket associated with itself, which nothing guards
    // against.
    Assertions.assertTrue(ticketAssociationRepository.findAll().isEmpty());
  }

  @Test
  void mergeRepointsAnAssociationWithAThirdTicket() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    Ticket third = createTicket("Third");
    associate(discarded, third);

    merge(retained, discarded);

    List<TicketAssociation> associations = ticketAssociationRepository.findAll();
    Assertions.assertEquals(1, associations.size());
    Assertions.assertEquals(retained.getId(), associations.get(0).getAssociationSource().getId());
  }

  @Test
  void mergeLeavesOneAssociationWhenBothTicketsLinkToTheSameThirdTicket() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    Ticket third = createTicket("Third");
    associate(retained, third);
    associate(discarded, third);

    merge(retained, discarded);

    // ticket_association has no unique constraint, so a duplicate would simply render twice.
    Assertions.assertEquals(1, ticketAssociationRepository.findAll().size());
  }

  @Test
  void mergeCopiesJsonFieldsTheRetainedTicketLacksAndKeepsItsOwnOnACollision() throws Exception {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    addJsonField(retained, "Tga Entry", "{\"kept\":true}");
    addJsonField(discarded, "Tga Entry", "{\"kept\":false}");
    addJsonField(discarded, "Hpra Entry", "{\"copied\":true}");

    merge(retained, discarded);

    inTransaction(
        status -> {
          Set<JsonField> fields =
              ticketRepository.findById(retained.getId()).orElseThrow().getJsonFields();
          Assertions.assertEquals(2, fields.size());
          JsonField tgaEntry =
              fields.stream()
                  .filter(f -> "Tga Entry".equals(f.getName()))
                  .findFirst()
                  .orElseThrow();
          Assertions.assertTrue(tgaEntry.getValue().toString().contains("true"));
          return null;
        });
  }

  // -------------------------------------------------------------------------------------------
  // Lifecycle and preview
  // -------------------------------------------------------------------------------------------

  @Test
  void mergeDeletesTheDiscardedTicket() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");

    merge(retained, discarded);

    withAuth()
        .when()
        .get(getSnomioLocation() + "/api/tickets/" + discarded.getId())
        .then()
        .statusCode(404);
  }

  @Test
  void mergingATicketIntoItselfIsRejected() {
    Ticket retained = createTicket("Retained");

    withAuth()
        .contentType(ContentType.JSON)
        .body(mergeBody(retained, retained, true, List.of()))
        .when()
        .post(getSnomioLocation() + MERGE_URL)
        .then()
        .statusCode(400);
  }

  @Test
  void mergingAnUnknownTicketIsRejected() {
    Ticket retained = createTicket("Retained");

    withAuth()
        .contentType(ContentType.JSON)
        .body(mergeBody(retained.getId(), 987654321L, true, List.of()))
        .when()
        .post(getSnomioLocation() + MERGE_URL)
        .then()
        .statusCode(404);
  }

  @Test
  void previewReportsWhatWouldTransferAndChangesNothing() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded", "a description worth keeping");
    addComment(discarded, "one");
    addComment(discarded, "two");

    TicketMergePreviewDto preview = preview(retained, discarded);

    Assertions.assertTrue(preview.mergeable());
    Assertions.assertEquals(2, preview.commentsToTransfer());
    Assertions.assertEquals("a description worth keeping", preview.descriptionToComment());

    // Cancelling means never calling POST, so both tickets must be untouched.
    Assertions.assertTrue(ticketRepository.findById(discarded.getId()).isPresent());
    Assertions.assertEquals(
        2,
        commentRepository.findAll().stream()
            .filter(c -> c.getTicket().getId().equals(discarded.getId()))
            .count());
  }

  @Test
  void previewReportsBlockersWithoutFailing() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded");
    addProduct(discarded, "a product");

    TicketMergePreviewDto preview = preview(retained, discarded);

    // A blocked merge is still a valid preview - the dialog needs to explain the block.
    Assertions.assertFalse(preview.mergeable());
    Assertions.assertFalse(preview.blockers().isEmpty());
  }

  @Test
  void previewCountsMatchWhatTheMergeActuallyDoes() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Discarded", "a description");
    addComment(discarded, "one");
    addComment(discarded, "two");

    TicketMergePreviewDto preview = preview(retained, discarded);
    long before = commentRepository.count();

    merge(retained, discarded);

    long expected = before + (preview.descriptionToComment() == null ? 0 : 1);
    Assertions.assertEquals(expected, commentRepository.count());
    Assertions.assertEquals(
        expected,
        commentRepository.findAll().stream()
            .filter(c -> c.getTicket().getId().equals(retained.getId()))
            .count());
  }

  @Test
  void aBlockedMergeLeavesTheRetainedTicketUntouched() {
    Ticket retained = createTicket("Retained", "untouched");
    Ticket discarded = createTicket("Discarded");
    addComment(discarded, "should not move");
    attachTaskAssociation(discarded, "AU-9999");

    withAuth()
        .contentType(ContentType.JSON)
        .body(mergeBody(retained, discarded, true, List.of()))
        .when()
        .post(getSnomioLocation() + MERGE_URL)
        .then()
        .statusCode(409);

    Assertions.assertEquals(
        "untouched", ticketRepository.findById(retained.getId()).orElseThrow().getDescription());
    Assertions.assertEquals(
        discarded.getId(), commentRepository.findAll().get(0).getTicket().getId());
  }

  // -------------------------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------------------------

  private TicketDtoExtended merge(Ticket retained, Ticket discarded) {
    return mergeWithChoices(retained, discarded, List.of());
  }

  private TicketDtoExtended mergeWithChoices(
      Ticket retained, Ticket discarded, List<AdditionalFieldMergeChoice> choices) {
    return withAuth()
        .contentType(ContentType.JSON)
        .body(mergeBody(retained, discarded, true, choices))
        .when()
        .post(getSnomioLocation() + MERGE_URL)
        .then()
        .statusCode(200)
        .extract()
        .as(TicketDtoExtended.class);
  }

  private TicketMergePreviewDto preview(Ticket retained, Ticket discarded) {
    return withAuth()
        .queryParam("retainedTicketId", retained.getId())
        .queryParam("discardedTicketId", discarded.getId())
        .when()
        .get(getSnomioLocation() + PREVIEW_URL)
        .then()
        .statusCode(200)
        .extract()
        .as(TicketMergePreviewDto.class);
  }

  private String mergeBody(
      Ticket retained,
      Ticket discarded,
      boolean transferAttachments,
      List<AdditionalFieldMergeChoice> choices) {
    return mergeBody(retained.getId(), discarded.getId(), transferAttachments, choices);
  }

  private String mergeBody(
      Long retainedId,
      Long discardedId,
      boolean transferAttachments,
      List<AdditionalFieldMergeChoice> choices) {
    try {
      return objectMapper.writeValueAsString(
          new TicketMergeRequest(retainedId, discardedId, transferAttachments, choices));
    } catch (Exception e) {
      throw new IllegalStateException("could not serialise merge request", e);
    }
  }

  private Ticket createTicket(String title) {
    return createTicket(title, title + " description");
  }

  private Ticket createTicket(String title, String description) {
    TicketDto dto =
        TicketDto.builder()
            .title(title)
            .description(description)
            .created(Instant.now())
            .createdBy("cgillespie")
            .build();

    TicketDto created =
        withAuth()
            .contentType(ContentType.JSON)
            .body(dto)
            .when()
            .post(getSnomioLocation() + "/api/tickets")
            .then()
            .statusCode(200)
            .extract()
            .as(TicketDto.class);

    return ticketRepository.findById(created.getId()).orElseThrow();
  }

  private void addComment(Ticket ticket, String text) {
    withAuth()
        .contentType(ContentType.JSON)
        .body(CommentDto.builder().text(text).build())
        .when()
        .post(getSnomioLocation() + "/api/tickets/" + ticket.getId() + "/comments")
        .then()
        .statusCode(200);
  }

  /**
   * Runs {@code callback} in its own committed transaction, so lazy collections can be read and new
   * rows can reference managed entities rather than detached ones.
   */
  private <T> T inTransaction(TransactionCallback<T> callback) {
    return new TransactionTemplate(transactionManager).execute(callback);
  }

  /** Returns the id of the new association row. */
  private Long addExternalRequestor(Ticket ticket, String requestorName, LocalDate dateRequested) {
    inTransaction(
        status -> {
          Ticket managed = ticketRepository.findById(ticket.getId()).orElseThrow();
          ExternalRequestor requestor =
              externalRequestorRepository.findByName(requestorName).orElseThrow();
          TicketExternalRequestor association =
              TicketExternalRequestor.builder()
                  .ticket(managed)
                  .externalRequestor(requestor)
                  .dateRequested(dateRequested)
                  .build();
          managed.getTicketExternalRequestors().add(association);
          return ticketRepository.saveAndFlush(managed);
        });
    // Read back rather than taken from the builder's instance: the save merges the ticket, and the
    // cascade persists a copy of the association, leaving that instance without an id.
    return inTransaction(
        status ->
            ticketRepository
                .findById(ticket.getId())
                .orElseThrow()
                .getTicketExternalRequestors()
                .stream()
                .filter(r -> requestorName.equals(r.getExternalRequestor().getName()))
                .findFirst()
                .orElseThrow()
                .getId());
  }

  private void addLabel(Ticket ticket, String labelName) {
    inTransaction(
        status -> {
          Ticket managed = ticketRepository.findById(ticket.getId()).orElseThrow();
          Label label = labelRepository.findByName(labelName).orElseThrow();
          managed.getLabels().add(label);
          return ticketRepository.saveAndFlush(managed);
        });
  }

  private AdditionalFieldValue addFieldValue(Ticket ticket, String typeName, String valueOf) {
    AdditionalFieldValue value =
        inTransaction(
            status -> {
              AdditionalFieldType type =
                  additionalFieldTypeRepository.findByName(typeName).orElseThrow();
              return additionalFieldValueRepository.save(
                  AdditionalFieldValue.builder()
                      .additionalFieldType(type)
                      .valueOf(valueOf)
                      .build());
            });
    linkFieldValue(ticket, value);
    return value;
  }

  private void linkFieldValue(Ticket ticket, AdditionalFieldValue value) {
    inTransaction(
        status -> {
          Ticket managed = ticketRepository.findById(ticket.getId()).orElseThrow();
          managed
              .getAdditionalFieldValues()
              .add(additionalFieldValueRepository.findById(value.getId()).orElseThrow());
          return ticketRepository.saveAndFlush(managed);
        });
  }

  private List<String> fieldValuesOf(Ticket ticket) {
    return inTransaction(
        status ->
            ticketRepository
                .findById(ticket.getId())
                .orElseThrow()
                .getAdditionalFieldValues()
                .stream()
                .map(AdditionalFieldValue::getValueOf)
                .toList());
  }

  private void addProduct(Ticket ticket, String name) {
    // Only non-null is validated at persist. The pack type is set because deriving it from an
    // empty package throws during JSON serialisation.
    PackageDetails<MedicationProductDetails> packageDetails = new PackageDetails<>();
    packageDetails.setPackType(PackType.NORMAL);
    productRepository.save(
        Product.builder()
            .name(name)
            .ticket(ticket)
            .action(ProductAction.CREATE)
            .packageDetails(packageDetails)
            .build());
  }

  private void addJsonField(Ticket ticket, String name, String json) throws Exception {
    var value = objectMapper.readTree(json);
    inTransaction(
        status -> {
          Ticket managed = ticketRepository.findById(ticket.getId()).orElseThrow();
          managed
              .getJsonFields()
              .add(JsonField.builder().ticket(managed).name(name).value(value).build());
          return ticketRepository.saveAndFlush(managed);
        });
  }

  private void attachTaskAssociation(Ticket ticket, String taskId) {
    inTransaction(
        status -> {
          Ticket managed = ticketRepository.findById(ticket.getId()).orElseThrow();
          TaskAssociation association =
              taskAssociationRepository.save(
                  TaskAssociation.builder().ticket(managed).taskId(taskId).build());
          managed.setTaskAssociation(association);
          return ticketRepository.saveAndFlush(managed);
        });
  }

  private void associate(Ticket source, Ticket target) {
    ticketAssociationRepository.save(
        TicketAssociation.builder()
            .associationSource(ticketRepository.findById(source.getId()).orElseThrow())
            .associationTarget(ticketRepository.findById(target.getId()).orElseThrow())
            .build());
  }

  private void closeTicket(Ticket ticket) {
    inTransaction(
        status -> {
          State closed = stateRepository.findByLabel("Closed").orElseThrow();
          Ticket managed = ticketRepository.findById(ticket.getId()).orElseThrow();
          managed.setState(closed);
          return ticketRepository.saveAndFlush(managed);
        });
  }
}
