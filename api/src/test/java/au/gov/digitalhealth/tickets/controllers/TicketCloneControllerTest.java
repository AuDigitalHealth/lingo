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

import au.gov.digitalhealth.tickets.CommentDto;
import au.gov.digitalhealth.tickets.TicketCloneRequest;
import au.gov.digitalhealth.tickets.TicketDto;
import au.gov.digitalhealth.tickets.TicketDtoExtended;
import au.gov.digitalhealth.tickets.TicketTestBaseLocal;
import au.gov.digitalhealth.tickets.models.AdditionalFieldType;
import au.gov.digitalhealth.tickets.models.AdditionalFieldValue;
import au.gov.digitalhealth.tickets.models.Attachment;
import au.gov.digitalhealth.tickets.models.Comment;
import au.gov.digitalhealth.tickets.models.ExternalRequestor;
import au.gov.digitalhealth.tickets.models.JsonField;
import au.gov.digitalhealth.tickets.models.Label;
import au.gov.digitalhealth.tickets.models.TaskAssociation;
import au.gov.digitalhealth.tickets.models.Ticket;
import au.gov.digitalhealth.tickets.models.TicketAssociation;
import au.gov.digitalhealth.tickets.models.TicketExternalRequestor;
import au.gov.digitalhealth.tickets.repository.AdditionalFieldTypeRepository;
import au.gov.digitalhealth.tickets.repository.AdditionalFieldValueRepository;
import au.gov.digitalhealth.tickets.repository.AttachmentRepository;
import au.gov.digitalhealth.tickets.repository.CommentRepository;
import au.gov.digitalhealth.tickets.repository.ExternalRequestorRepository;
import au.gov.digitalhealth.tickets.repository.IterationRepository;
import au.gov.digitalhealth.tickets.repository.LabelRepository;
import au.gov.digitalhealth.tickets.repository.PriorityBucketRepository;
import au.gov.digitalhealth.tickets.repository.StateRepository;
import au.gov.digitalhealth.tickets.repository.TaskAssociationRepository;
import au.gov.digitalhealth.tickets.repository.TicketAssociationRepository;
import au.gov.digitalhealth.tickets.repository.TicketRepository;
import au.gov.digitalhealth.tickets.service.TicketDueDateService;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.restassured.http.ContentType;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * End to end coverage of ticket cloning (issue #2083).
 *
 * <p>Like {@link TicketMergeControllerTest}, this is deliberately not {@code @Transactional}: the
 * clone runs in the server's own transaction over HTTP, so fixture rows are committed first through
 * {@link #inTransaction}.
 */
class TicketCloneControllerTest extends TicketTestBaseLocal {

  @Autowired private TicketRepository ticketRepository;
  @Autowired private CommentRepository commentRepository;
  @Autowired private AttachmentRepository attachmentRepository;
  @Autowired private LabelRepository labelRepository;
  @Autowired private StateRepository stateRepository;
  @Autowired private IterationRepository iterationRepository;
  @Autowired private PriorityBucketRepository priorityBucketRepository;
  @Autowired private ExternalRequestorRepository externalRequestorRepository;
  @Autowired private AdditionalFieldTypeRepository additionalFieldTypeRepository;
  @Autowired private AdditionalFieldValueRepository additionalFieldValueRepository;
  @Autowired private TaskAssociationRepository taskAssociationRepository;
  @Autowired private TicketAssociationRepository ticketAssociationRepository;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private PlatformTransactionManager transactionManager;
  @Autowired private JdbcTemplate jdbcTemplate;
  @Autowired private TicketDueDateService ticketDueDateService;

  @Test
  void cloneCopiesTheTicketsFieldsUnderAPrefixedTitle() throws Exception {
    Ticket source = createTicket("Paracetamol 500 mg", "<p>the description</p>");
    addLabel(source, "S8");
    addLabel(source, "Nestle Crunch");
    addExternalRequestor(source, "TGA", LocalDate.of(2026, 3, 1));
    addJsonField(source, "Tga Entry", "{\"artg\":\"12345\"}");
    LocalDate dueDate = LocalDate.of(2026, 12, 25);
    inTransaction(
        status -> {
          Ticket managed = ticketRepository.findById(source.getId()).orElseThrow();
          managed.setAssignee("cgillespie");
          managed.setState(stateRepository.findByLabel("Closed").orElseThrow());
          managed.setIteration(iterationRepository.findByName("August Release").orElseThrow());
          managed.setPriorityBucket(priorityBucketRepository.findByName("asap").orElseThrow());
          managed.setDueDate(dueDate);
          return ticketRepository.saveAndFlush(managed);
        });

    TicketDtoExtended clone = cloneTicket(source, false, false);

    Assertions.assertNotEquals(source.getId(), clone.getId());
    Assertions.assertNotEquals(source.getTicketNumber(), clone.getTicketNumber());
    Assertions.assertEquals("Cloned - Paracetamol 500 mg", clone.getTitle());

    inTransaction(
        status -> {
          Ticket copy = ticketRepository.findById(clone.getId()).orElseThrow();
          Assertions.assertEquals("<p>the description</p>", copy.getDescription());
          Assertions.assertEquals("cgillespie", copy.getAssignee());
          Assertions.assertEquals("Closed", copy.getState().getLabel());
          Assertions.assertEquals("August Release", copy.getIteration().getName());
          Assertions.assertEquals("asap", copy.getPriorityBucket().getName());
          Assertions.assertEquals(dueDate, copy.getDueDate());
          Assertions.assertEquals(
              Set.of("S8", "Nestle Crunch"),
              copy.getLabels().stream().map(Label::getName).collect(Collectors.toSet()));

          Assertions.assertEquals(1, copy.getTicketExternalRequestors().size());
          TicketExternalRequestor requestor = copy.getTicketExternalRequestors().iterator().next();
          Assertions.assertEquals("TGA", requestor.getExternalRequestor().getName());
          Assertions.assertEquals(LocalDate.of(2026, 3, 1), requestor.getDateRequested());

          Assertions.assertEquals(1, copy.getJsonFields().size());
          JsonField jsonField = copy.getJsonFields().iterator().next();
          Assertions.assertEquals("Tga Entry", jsonField.getName());
          Assertions.assertEquals("12345", jsonField.getValue().get("artg").asText());
          return null;
        });

    // The source's JSON field is untouched and still its own row.
    inTransaction(
        status -> {
          Ticket original = ticketRepository.findById(source.getId()).orElseThrow();
          Assertions.assertEquals("Paracetamol 500 mg", original.getTitle());
          Assertions.assertEquals(1, original.getJsonFields().size());
          Ticket copy = ticketRepository.findById(clone.getId()).orElseThrow();
          Assertions.assertNotEquals(
              original.getJsonFields().iterator().next().getId(),
              copy.getJsonFields().iterator().next().getId());
          return null;
        });
  }

  @Test
  void cloneGivesOrdinaryFieldsTheirOwnRowAndSharesSharedValueRows() {
    Ticket source = createTicket("Source");
    AdditionalFieldValue startDate =
        addFieldValue(source, "StartDate", "2026-03-01T00:00:00.000+10:00");
    AdditionalFieldValue artgId = addFieldValue(source, "ARTGID", "123456");

    TicketDtoExtended clone = cloneTicket(source, false, false);

    inTransaction(
        status -> {
          Ticket copy = ticketRepository.findById(clone.getId()).orElseThrow();
          Assertions.assertEquals(2, copy.getAdditionalFieldValues().size());

          AdditionalFieldValue copiedStartDate = valueOfType(copy, "StartDate");
          Assertions.assertEquals("2026-03-01T00:00:00.000+10:00", copiedStartDate.getValueOf());
          Assertions.assertNotEquals(startDate.getId(), copiedStartDate.getId());

          AdditionalFieldValue copiedArtgId = valueOfType(copy, "ARTGID");
          Assertions.assertEquals(artgId.getId(), copiedArtgId.getId());
          return null;
        });

    inTransaction(
        status -> {
          Ticket original = ticketRepository.findById(source.getId()).orElseThrow();
          Assertions.assertEquals(startDate.getId(), valueOfType(original, "StartDate").getId());
          Assertions.assertEquals(artgId.getId(), valueOfType(original, "ARTGID").getId());
          return null;
        });
  }

  @Test
  void cloneKeepsAStoredDateExactlyEvenWhenItIsNotInAnInputFormat() {
    // The create path would reject this as input; a stored legacy value must still clone.
    Ticket source = createTicket("Source");
    addFieldValue(source, "StartDate", "2026-02-01");

    TicketDtoExtended clone = cloneTicket(source, false, false);

    inTransaction(
        status -> {
          Ticket copy = ticketRepository.findById(clone.getId()).orElseThrow();
          Assertions.assertEquals("2026-02-01", valueOfType(copy, "StartDate").getValueOf());
          return null;
        });
  }

  @Test
  void cloneLeavesCommentsAndAttachmentsBehindUnlessAsked() {
    Ticket source = createTicket("Source");
    addComment(source, "a comment");
    addAttachment(source, "label.png");

    TicketDtoExtended clone = cloneTicket(source, false, false);

    Assertions.assertTrue(commentRepository.findByTicket_Id(clone.getId()).isEmpty());
    Assertions.assertTrue(attachmentsOf(clone.getId()).isEmpty());
    Assertions.assertEquals(1, commentRepository.findByTicket_Id(source.getId()).size());
    Assertions.assertEquals(1, attachmentsOf(source.getId()).size());
  }

  @Test
  void cloneCopiesCommentsAsNewRowsKeepingTheirAuthorAndDatesWhenAsked() {
    Ticket source = createTicket("Source");
    addComment(source, "first");
    addComment(source, "second");
    Instant firstWritten = Instant.parse("2026-03-04T02:00:00Z");
    Instant secondWritten = Instant.parse("2026-03-05T02:00:00Z");
    List<Comment> originals = commentRepository.findByTicket_Id(source.getId());
    for (Comment original : originals) {
      setAuditDetails(
          "comment",
          original.getId(),
          "first".equals(original.getText()) ? firstWritten : secondWritten,
          "another-author");
    }

    TicketDtoExtended clone = cloneTicket(source, false, true);

    // Newest first, as every later read of the ticket returns them.
    Assertions.assertEquals(
        List.of("second", "first"), clone.getComments().stream().map(CommentDto::getText).toList());

    List<Comment> copied = commentRepository.findByTicket_Id(clone.getId());
    Assertions.assertEquals(2, copied.size());
    Assertions.assertEquals(2, commentRepository.findByTicket_Id(source.getId()).size());
    Set<Long> originalIds = originals.stream().map(Comment::getId).collect(Collectors.toSet());
    for (Comment copy : copied) {
      Assertions.assertFalse(originalIds.contains(copy.getId()));
      Instant written = "first".equals(copy.getText()) ? firstWritten : secondWritten;
      Assertions.assertEquals(written, copy.getCreated());
      Assertions.assertEquals(written, copy.getModified());
      Assertions.assertEquals("another-author", copy.getCreatedBy());
      Assertions.assertEquals("another-author", copy.getModifiedBy());
    }
  }

  @Test
  void cloneCopiesAttachmentsAsRowsSharingTheStoredFile() {
    Ticket source = createTicket("Source");
    Attachment original = addAttachment(source, "label.png");

    TicketDtoExtended clone = cloneTicket(source, true, false);

    Assertions.assertEquals(1, clone.getAttachments().size());
    List<Attachment> copied = attachmentsOf(clone.getId());
    Assertions.assertEquals(1, copied.size());
    Attachment copy = copied.get(0);
    Assertions.assertNotEquals(original.getId(), copy.getId());
    Assertions.assertEquals("label.png", copy.getFilename());
    Assertions.assertEquals(original.getLocation(), copy.getLocation());
    Assertions.assertEquals(original.getSha256(), copy.getSha256());
    Assertions.assertEquals(original.getLength(), copy.getLength());
    Assertions.assertEquals(original.getJiraCreated(), copy.getJiraCreated());
    Assertions.assertEquals(UPLOADED, copy.getCreated());
    Assertions.assertEquals("another-author", copy.getCreatedBy());

    // Deleting the clone must not take the source's attachment with it.
    withAuth()
        .when()
        .delete(getSnomioLocation() + "/api/tickets/" + clone.getId())
        .then()
        .statusCode(204);

    List<Attachment> remaining = attachmentsOf(source.getId());
    Assertions.assertEquals(1, remaining.size());
    Assertions.assertEquals(original.getId(), remaining.get(0).getId());
  }

  @Test
  void cloneKeepsAnEmptyDueDateRatherThanCalculatingOne() {
    Ticket source = createTicket("Source");
    inTransaction(
        status -> {
          Ticket managed = ticketRepository.findById(source.getId()).orElseThrow();
          managed.setPriorityBucket(priorityBucketRepository.findByName("asap").orElseThrow());
          managed.setDueDate(null);
          return ticketRepository.saveAndFlush(managed);
        });
    // Without this the test would pass whatever the clone did.
    Boolean wouldCalculate =
        inTransaction(
            status ->
                ticketDueDateService
                    .calculateDueDate(ticketRepository.findById(source.getId()).orElseThrow())
                    .isPresent());
    Assertions.assertEquals(
        Boolean.TRUE, wouldCalculate, "the asap priority should give a calculated due date");

    TicketDtoExtended clone = cloneTicket(source, false, false);

    Assertions.assertNull(clone.getDueDate());
    inTransaction(
        status -> {
          Assertions.assertNull(
              ticketRepository.findById(clone.getId()).orElseThrow().getDueDate());
          return null;
        });
  }

  @Test
  void cloneOfATitleTooLongForThePrefixIsRefusedUnlessGivenATitle() {
    Ticket source = createTicket("x".repeat(250));

    withAuth()
        .contentType(ContentType.JSON)
        .body(new TicketCloneRequest(false, false, null))
        .when()
        .post(getSnomioLocation() + "/api/tickets/" + source.getId() + "/clone")
        .then()
        .statusCode(400);

    TicketDtoExtended clone =
        withAuth()
            .contentType(ContentType.JSON)
            .body(new TicketCloneRequest(false, false, "  Cloned - shortened  "))
            .when()
            .post(getSnomioLocation() + "/api/tickets/" + source.getId() + "/clone")
            .then()
            .statusCode(200)
            .extract()
            .as(TicketDtoExtended.class);
    Assertions.assertEquals("Cloned - shortened", clone.getTitle());

    withAuth()
        .contentType(ContentType.JSON)
        .body(new TicketCloneRequest(false, false, "y".repeat(256)))
        .when()
        .post(getSnomioLocation() + "/api/tickets/" + source.getId() + "/clone")
        .then()
        .statusCode(400);
  }

  @Test
  void cloneIsAssociatedWithTheOriginal() {
    Ticket source = createTicket("Source");

    TicketDtoExtended clone = cloneTicket(source, false, false);

    List<TicketAssociation> associations =
        inTransaction(
            status ->
                ticketAssociationRepository.findAll().stream()
                    .filter(a -> a.getAssociationSource().getId().equals(clone.getId()))
                    .peek(a -> a.getAssociationTarget().getId())
                    .toList());
    Assertions.assertEquals(1, associations.size());
    Assertions.assertEquals(source.getId(), associations.get(0).getAssociationTarget().getId());
  }

  @Test
  void cloneDoesNotCopyTheTaskAssociation() {
    Ticket source = createTicket("Source");
    inTransaction(
        status -> {
          Ticket managed = ticketRepository.findById(source.getId()).orElseThrow();
          TaskAssociation association =
              taskAssociationRepository.save(
                  TaskAssociation.builder().ticket(managed).taskId("AU-TASK-1").build());
          managed.setTaskAssociation(association);
          return ticketRepository.saveAndFlush(managed);
        });

    TicketDtoExtended clone = cloneTicket(source, false, false);

    Assertions.assertNull(clone.getTaskAssociation());
    inTransaction(
        status -> {
          Assertions.assertNull(
              ticketRepository.findById(clone.getId()).orElseThrow().getTaskAssociation());
          Assertions.assertNotNull(
              ticketRepository.findById(source.getId()).orElseThrow().getTaskAssociation());
          return null;
        });
  }

  @Test
  void cloneWithoutABodyCopiesNeitherCommentsNorAttachments() {
    Ticket source = createTicket("Source");
    addComment(source, "a comment");
    addAttachment(source, "label.png");

    TicketDtoExtended clone =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .post(getSnomioLocation() + "/api/tickets/" + source.getId() + "/clone")
            .then()
            .statusCode(200)
            .extract()
            .as(TicketDtoExtended.class);

    Assertions.assertEquals("Cloned - Source", clone.getTitle());
    Assertions.assertTrue(commentRepository.findByTicket_Id(clone.getId()).isEmpty());
    Assertions.assertTrue(attachmentsOf(clone.getId()).isEmpty());
  }

  @Test
  void cloneOfAMissingTicketIsNotFound() {
    withAuth()
        .contentType(ContentType.JSON)
        .body(new TicketCloneRequest(true, true, null))
        .when()
        .post(getSnomioLocation() + "/api/tickets/999999999/clone")
        .then()
        .statusCode(404);
  }

  // -------------------------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------------------------

  private TicketDtoExtended cloneTicket(
      Ticket source, boolean copyAttachments, boolean copyComments) {
    return withAuth()
        .contentType(ContentType.JSON)
        .body(new TicketCloneRequest(copyAttachments, copyComments, null))
        .when()
        .post(getSnomioLocation() + "/api/tickets/" + source.getId() + "/clone")
        .then()
        .statusCode(200)
        .extract()
        .as(TicketDtoExtended.class);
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

  private static final Instant UPLOADED = Instant.parse("2025-06-01T02:00:00Z");

  /**
   * An attachment row only, imported from Jira and uploaded by someone other than the test user.
   * The clone never touches the file, so none is written.
   */
  private Attachment addAttachment(Ticket ticket, String filename) {
    String sha = "ab" + "cd" + "0".repeat(60);
    Attachment saved =
        inTransaction(
            status ->
                attachmentRepository.save(
                    Attachment.builder()
                        .filename(filename)
                        .description(filename)
                        .location("ab/cd/" + sha)
                        .length(42L)
                        .sha256(sha)
                        .jiraCreated(UPLOADED)
                        .ticket(ticketRepository.findById(ticket.getId()).orElseThrow())
                        .build()));
    setAuditDetails("attachment", saved.getId(), UPLOADED, "another-author");
    return inTransaction(status -> attachmentRepository.findById(saved.getId()).orElseThrow());
  }

  /**
   * Sets a row's author and timestamps directly. JPA cannot: {@code created} and {@code created_by}
   * are not updatable, and auditing fills them with the test user and now.
   */
  private void setAuditDetails(String table, Long id, Instant when, String author) {
    jdbcTemplate.update(
        "UPDATE "
            + table
            + " SET created = ?, created_by = ?, modified = ?, modified_by = ? WHERE id = ?",
        Timestamp.from(when),
        author,
        Timestamp.from(when),
        author,
        id);
  }

  private List<Attachment> attachmentsOf(Long ticketId) {
    return inTransaction(
        status ->
            attachmentRepository.findAll().stream()
                .filter(a -> a.getTicket() != null && ticketId.equals(a.getTicket().getId()))
                .toList());
  }

  private <T> T inTransaction(TransactionCallback<T> callback) {
    return new TransactionTemplate(transactionManager).execute(callback);
  }

  private void addExternalRequestor(Ticket ticket, String requestorName, LocalDate dateRequested) {
    inTransaction(
        status -> {
          Ticket managed = ticketRepository.findById(ticket.getId()).orElseThrow();
          ExternalRequestor requestor =
              externalRequestorRepository.findByName(requestorName).orElseThrow();
          managed
              .getTicketExternalRequestors()
              .add(
                  TicketExternalRequestor.builder()
                      .ticket(managed)
                      .externalRequestor(requestor)
                      .dateRequested(dateRequested)
                      .build());
          return ticketRepository.saveAndFlush(managed);
        });
  }

  private void addLabel(Ticket ticket, String labelName) {
    inTransaction(
        status -> {
          Ticket managed = ticketRepository.findById(ticket.getId()).orElseThrow();
          managed.getLabels().add(labelRepository.findByName(labelName).orElseThrow());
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
    inTransaction(
        status -> {
          Ticket managed = ticketRepository.findById(ticket.getId()).orElseThrow();
          managed
              .getAdditionalFieldValues()
              .add(additionalFieldValueRepository.findById(value.getId()).orElseThrow());
          return ticketRepository.saveAndFlush(managed);
        });
    return value;
  }

  private static AdditionalFieldValue valueOfType(Ticket ticket, String typeName) {
    return ticket.getAdditionalFieldValues().stream()
        .filter(v -> typeName.equals(v.getAdditionalFieldType().getName()))
        .findFirst()
        .orElseThrow();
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
}
